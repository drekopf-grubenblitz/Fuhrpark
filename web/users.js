"use strict";

(() => {
  const roleLabels = {admin:"Administrator", editor:"Bearbeiter"};
  const userDialog = $("userDialog");
  const deleteDialog = $("deleteUserDialog");
  const auditDate = new Intl.DateTimeFormat("de-DE",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Berlin"});
  let viewer, selected, deleting, busy = false;

  async function api(path, method = "GET", data) {
    const response = await fetch("/api/" + path,{
      method, cache:"no-store",
      ...(data ? {headers:{"Content-Type":"application/json"},body:JSON.stringify(data)} : {})
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Die Benutzerverwaltung ist nicht verfügbar.");
    return result;
  }

  function errorAt(id, message = "") {
    $(id).textContent = message;
    $(id).hidden = !message;
  }

  function accessText(user) {
    return user.active ? "Aktiv" : "Gesperrt";
  }

  function userRow(user) {
    const row = node("tr");
    const identity = node("td","user-ident");
    identity.append(node("strong","",user.name),node("small","",user.email + (user.owner ? " · Eigentümer" : "")));
    const status = node("td","user-access");
    status.append(node("span","pill " + (user.active ? "ok" : "past"),accessText(user)),
      node("small","",user.linked ? "Firmenkonto zugeordnet" : "Firmenkonto noch nicht zugeordnet"));
    const actionCell = node("td");
    const actions = node("div","user-actions");
    if (user.active && user.role === "editor") {
      actions.append(button("Als Nutzer ansehen","button",startPreview));
    }
    actions.append(button("Bearbeiten","button",() => editUser(user)));
    if (!user.owner && user.id !== viewer.id) {
      actions.append(button(user.active ? "Sperren" : "Aktivieren","button",() => changeStatus(user)),
        button("Löschen","button danger-outline",() => openDelete(user)));
    }
    for (const action of actions.children) action.setAttribute("aria-label",action.textContent + " · " + user.email);
    actionCell.append(actions);
    row.append(identity,node("td","",roleLabels[user.role]),status,actionCell);
    return row;
  }

  function auditText(payload, fallback) {
    if (!payload) return fallback;
    const value = JSON.parse(payload);
    return [value.name,roleLabels[value.role],accessText(value)].join(" · ");
  }

  function auditRow(entry) {
    const row = node("tr");
    row.append(...[
      auditDate.format(new Date(entry.changed_at)), entry.actor, entry.email,
      auditText(entry.before_state,"Neu angelegt"), auditText(entry.after_state,"Zugang gelöscht")
    ].map(value => node("td","",value)));
    return row;
  }

  let userListVersion = "";
  let userLoad = 0;
  async function loadUsers(message = "", background = false) {
    const request = ++userLoad;
    if (!background) $("userStatus").textContent = "Benutzer werden geladen …";
    try {
      const {users,audit} = await api("users");
      if (request !== userLoad) return;
      const version = JSON.stringify([users,audit]);
      if (background && version === userListVersion) return;
      userListVersion = version;
      $("userRows").replaceChildren(...users.map(userRow));
      $("userAudit").replaceChildren(...audit.map(auditRow));
      $("userStatus").textContent = message || (users.length === 1 ? "1 Zugang" : users.length + " Zugänge");
    } catch (error) {
      if (request !== userLoad) return;
      userListVersion = "";
      $("userRows").replaceChildren();
      $("userAudit").replaceChildren();
      $("userStatus").textContent = error.message;
    }
  }

  function editUser(user = null) {
    selected = user;
    const protectedAccess = user?.owner || user?.id === viewer.id;
    $("userDialogTitle").textContent = user ? "Zugang bearbeiten" : "Benutzer anlegen";
    $("userName").value = user?.name ?? "";
    $("userEmail").value = user?.email ?? "";
    $("userEmail").readOnly = Boolean(user);
    $("userOid").value = "";
    $("userOid").required = !user;
    $("userOidField").hidden = Boolean(user);
    $("userRole").value = user?.role ?? "editor";
    $("userActive").checked = user?.active ?? true;
    $("userRole").disabled = Boolean(protectedAccess);
    $("userActive").disabled = Boolean(protectedAccess);
    errorAt("userFormError");
    userDialog.showModal();
  }

  function setBusy(value, dialog, control) {
    busy = value;
    dialog.setAttribute("aria-busy", String(value));
    control.disabled = value;
    dialog.querySelector("[data-close]").disabled = value;
  }

  function mailDraft(result) {
    const subjects = {created:"Fuhrparkzugang eingerichtet", updated:"Dein Fuhrparkzugang wurde aktualisiert", locked:"Dein Fuhrparkzugang wurde gesperrt"};
    const link = $("userMail");
    link.hidden = !subjects[result.action];
    if (link.hidden) return;
    const body = "Hallo " + result.name + ",\n\n" + subjects[result.action] + ".\n\nFuhrpark: " + location.origin + "/\n";
    link.href = "mailto:" + encodeURIComponent(result.email) + "?subject=" + encodeURIComponent(subjects[result.action]) + "&body=" + encodeURIComponent(body);
  }

  async function saveUser(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true,userDialog,$("saveUser"));
    errorAt("userFormError");
    try {
      const result = await api("users",selected ? "PUT" : "POST",{
        id:selected?.id, version:selected?.version, oid:$("userOid").value,
        name:$("userName").value, email:$("userEmail").value, role:$("userRole").value, active:$("userActive").checked
      });
      userDialog.close();
      mailDraft(result);
      await loadUsers("Benutzerrechte gespeichert.");
    } catch (error) {
      errorAt("userFormError",error.message);
    } finally {
      setBusy(false,userDialog,$("saveUser"));
    }
  }

  async function changeStatus(user) {
    if (busy) return;
    busy = true;
    try {
      const result = await api("users","PUT",{...user,active:!user.active});
      mailDraft(result);
      await loadUsers(user.active ? "Zugang gesperrt." : "Zugang aktiviert.");
    } catch (error) {
      $("userStatus").textContent = error.message;
    } finally {
      busy = false;
    }
  }

  function openDelete(user) {
    deleting = user;
    errorAt("deleteUserError");
    $("deleteUserMessage").textContent = "Der Fuhrparkzugang für " + user.email + " wird entzogen. Die Änderung bleibt in der Historie sichtbar.";
    deleteDialog.showModal();
  }

  async function deleteUser() {
    if (busy) return;
    setBusy(true,deleteDialog,$("deleteUser"));
    try {
      await api("users","DELETE",{id:deleting.id,version:deleting.version,confirmed:true});
      deleteDialog.close();
      $("userMail").hidden = true;
      await loadUsers("Benutzerzugang gelöscht.");
    } catch (error) {
      errorAt("deleteUserError",error.message);
    } finally {
      setBusy(false,deleteDialog,$("deleteUser"));
    }
  }

  function startPreview() {
    document.body.dataset.rolePreview = "editor";
    $("usersNav").hidden = true;
    $("rolePreview").hidden = false;
    $("vehiclesNav").click();
    $("exitRolePreview").focus();
  }

  $("exitRolePreview").addEventListener("click",() => {
    delete document.body.dataset.rolePreview;
    $("rolePreview").hidden = true;
    $("usersNav").hidden = false;
    $("usersNav").click();
  });
  document.addEventListener("submit",event => {
    if (!document.body.dataset.rolePreview) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    notify("Die Bearbeitervorschau ist schreibgeschützt.");
  },true);
  $("usersNav").addEventListener("click",() => loadUsers());
  document.addEventListener("fleet-auto-sync",() => {
    if (!$("usersView").hidden && !busy) loadUsers("",true);
  });
  $("addUser").addEventListener("click",() => editUser());
  $("userForm").addEventListener("submit",saveUser);
  $("deleteUser").addEventListener("click",deleteUser);
  for (const dialog of [userDialog,deleteDialog]) {
    dialog.addEventListener("cancel",event => {if (busy) event.preventDefault();});
  }

  api("access").then(({user}) => {
    viewer = user;
    $("usersNav").hidden = user.role !== "admin";
  }).catch(() => {});
})();
