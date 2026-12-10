// Fixed first-party script served only on the deletion page. The password and
// browser-side session token stay in memory for this submission.
export const deletionScript = `
const form = document.getElementById("deletion-form");
const submit = document.getElementById("delete-button");
const status = document.getElementById("deletion-status");
const passwordInput = document.getElementById("password");

class SubmissionError extends Error {}

async function mutate(procedure, input, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch("/api/trpc/" + procedure, {
    method: "POST", credentials: "omit", redirect: "error", cache: "no-store",
    headers: headers, body: JSON.stringify({ json: input }),
  });
  const reply = await response.json();
  if (!response.ok || reply.error) {
    if (response.status === 429) throw new SubmissionError("Too many attempts. Please wait before trying again.");
    if (procedure === "dropiAuth.login") throw new SubmissionError("DROPi could not sign you in. Check your account and password.");
    throw new SubmissionError("DROPi could not confirm deletion. Check your account status before submitting another request.");
  }
  return reply.result.data.json;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submit.disabled || !form.reportValidity()) return;
  submit.disabled = true;
  status.textContent = "Submitting your deletion request…";
  const password = passwordInput.value;
  passwordInput.value = "";
  let token;
  let erased = false;
  try {
    const login = await mutate("dropiAuth.login", { identifier: document.getElementById("identifier").value.trim(), password: password });
    token = login.token;
    if (!token) throw new SubmissionError("DROPi could not establish your account session.");
    const result = await mutate("privacy.eraseAccount", { confirm: "ERASE_MY_DROPI_ACCOUNT", currentPassword: password }, token);
    erased = result.success === true;
    if (erased) {
      form.reset();
      form.hidden = true;
      status.textContent = "Your DROPi account has been erased. Its sessions and direct account identifiers have been removed.";
    } else {
      status.textContent = "Your account has active orders, deliveries or parcels. Resolve them and submit the request again.";
    }
  } catch (error) {
    status.textContent = error instanceof SubmissionError ? error.message
      : "The connection was interrupted. Check your account status before trying again.";
  } finally {
    if (token && !erased) {
      try { await mutate("dropiAuth.logout", null, token); } catch { /* The temporary session also has a server expiry. */ }
    }
    submit.disabled = false;
  }
});
submit.disabled = false;`;
