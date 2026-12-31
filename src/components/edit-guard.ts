import { useEffect, useRef } from "react";

let active: { current: boolean } | null = null;

export function allowNavigation() {
  if (!active?.current) return true;
  return window.confirm("职位还有未保存的修改。确定放弃这些修改并离开吗？");
}

// The web router uses pushState and the offline edition uses hash navigation.
// Neither generates beforeunload for an in-app route change.
export function useEditGuard() {
  const dirty = useRef(false);
  useEffect(() => {
    active = dirty;
    function beforeUnload(event: BeforeUnloadEvent) {
      if (!dirty.current) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      if (active === dirty) active = null;
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, []);
  return dirty;
}
