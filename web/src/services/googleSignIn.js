// Google Identity Services ("Sign in with Google"). The credential it gives is
// sent to the API as is; the page never decodes it to decide anything.
const GSI_SRC = "https://accounts.google.com/gsi/client";

let loading = null;
function load() {
  if (window.google && window.google.accounts && window.google.accounts.id) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = GSI_SRC;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => {
        loading = null;
        script.remove();
        reject(new Error("Google sign-in couldn't be loaded."));
      };
      document.head.appendChild(script);
    });
  }
  return loading;
}

export async function renderGoogleButton(el, clientId, onCredential) {
  await load();
  const { id } = window.google.accounts;
  id.initialize({ client_id: clientId, callback: ({ credential }) => onCredential(credential) });
  id.renderButton(el, { theme: "outline", size: "large", shape: "pill", text: "signin_with", width: Math.min(el.clientWidth || 320, 400) });
}
