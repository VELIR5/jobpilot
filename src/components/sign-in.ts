export async function submitSignIn(endpoint: "/api/gate", form: HTMLFormElement) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(Object.fromEntries(new FormData(form))),
  });
  const data = await response.json();
  if (!response.ok || data?.ok !== true) return data?.error || "验证失败，请重试";
  finishLogin();
  return "";
}

export function finishLogin() {
  const next = new URLSearchParams(location.search).get("next") || "/";
  let target: URL;
  try { target = new URL(next, location.origin); } catch { target = new URL("/", location.origin); }
  location.replace(target.origin === location.origin && next.startsWith("/") ? target.href : "/");
  return "";
}
