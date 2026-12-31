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

const destination = /^\/(?:invite|profile|onboarding\/(?:resume|confirm|preferences)|tracker(?:\/(?:new|[a-f0-9-]{36}))?|matches(?:\/[a-f0-9-]{36})?|applications(?:\/confirm)?)?$/i;

export function signInDestination(next: string | null) {
  if (!next || next.length > 4096) return "/";
  const [path] = next.split("?", 1);
  if (!destination.test(path)) return "/";
  return path + next.slice(path.length);
}

export function finishLogin() {
  location.replace(signInDestination(new URLSearchParams(location.search).get("next")));
  return "";
}
