// The chosen picture behind the conversation, covered by as much of the
// palette as text needs to stay readable. Side panes keep their own colour.

import { useEffect, useState } from "react";
import { useAppearance } from "../appearance.js";
import { readWallpaper } from "../wallpaper.js";

export function Wallpaper() {
  const { wallpaper, dim, blur } = useAppearance();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!wallpaper) return;
    let gone = false;
    let made: string | null = null;
    readWallpaper()
      .then((picture) => {
        if (gone || !picture) return;
        made = URL.createObjectURL(picture);
        setUrl(made);
      })
      .catch(() => {});
    return () => {
      gone = true;
      setUrl(null);
      if (made) URL.revokeObjectURL(made);
    };
  }, [wallpaper]);

  if (!wallpaper || !url) return null;
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      <img
        src={url}
        alt=""
        className="absolute size-full object-cover"
        // Grown by the blur, whose soft edge would otherwise show the page.
        style={blur ? { filter: `blur(${blur}px)`, scale: `${1 + blur / 300}` } : undefined}
      />
      <div className="absolute inset-0 bg-background" style={{ opacity: dim / 100 }} />
    </div>
  );
}
