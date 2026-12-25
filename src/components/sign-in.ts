export async function submitSignIn(endpoint: "/api/gate" | "/api/invite", form: HTMLFormElement) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(Object.fromEntries(new FormData(form))),
  });
  const data = await response.json();
  if (!response.ok || data?.ok !== true) return data?.error || "验证失败，请重试";
  const next = new URLSearchParams(location.search).get("next") || "/";
  const target = new URL(next, location.origin);
  location.replace(target.origin === location.origin && next.startsWith("/") ? target.href : "/");
  return "";
}
