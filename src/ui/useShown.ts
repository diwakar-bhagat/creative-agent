import { useEffect, useState } from "react";

/** false on the first paint, true on the next frame: lets a CSS entrance transition run on mount. */
export function useShown(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return shown;
}
