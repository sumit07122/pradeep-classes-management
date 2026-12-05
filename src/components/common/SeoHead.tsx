import React, { useEffect } from "react";

interface SeoHeadProps {
  title: string;
  description?: string;
  robots?: "index, follow" | "noindex, nofollow";
  canonicalPath?: string;
  structuredData?: Record<string, any> | null;
}

export const SeoHead: React.FC<SeoHeadProps> = ({
  title,
  description,
  robots = "noindex, nofollow",
  canonicalPath,
  structuredData,
}) => {
  useEffect(() => {
    if (typeof document === "undefined") return;

    document.title = title;

    const setMeta = (name: string, content: string, isProperty = false) => {
      const attr = isProperty ? "property" : "name";
      let el = document.querySelector(`meta[${attr}="${name}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, name);
        document.head.appendChild(el);
      }
      el.setAttribute("content", content);
    };

    setMeta("robots", robots);
    setMeta("googlebot", robots);

    if (description) {
      setMeta("description", description);
      setMeta("og:description", description, true);
      setMeta("twitter:description", description);
    }

    setMeta("og:title", title, true);
    setMeta("twitter:title", title);

    if (canonicalPath) {
      const origin =
        window.location.hostname === "localhost"
          ? "https://app.pradeepclasses.in"
          : window.location.origin;
      const href = `${origin}${canonicalPath.startsWith("/") ? canonicalPath : `/${canonicalPath}`}`;
      let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement("link");
        link.rel = "canonical";
        document.head.appendChild(link);
      }
      link.href = href;
      setMeta("og:url", href, true);
    }

    const scriptId = "pc-dynamic-jsonld";
    const existingScript = document.getElementById(scriptId);
    if (structuredData) {
      const script = existingScript || document.createElement("script");
      script.id = scriptId;
      script.setAttribute("type", "application/ld+json");
      script.textContent = JSON.stringify(structuredData);
      if (!existingScript) {
        document.head.appendChild(script);
      }
    } else if (existingScript) {
      existingScript.remove();
    }
  }, [title, description, robots, canonicalPath, structuredData]);

  return null;
};
