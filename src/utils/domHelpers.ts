/**
 * Safe DOM helpers for external navigation and printing without window.open / window.alert.
 */

export function openExternalUrl(url: string): boolean {
  if (!url || typeof document === "undefined") return false;
  try {
    const trimmed = url.trim();
    if (!trimmed) return false;
    const anchor = document.createElement("a");
    anchor.href = trimmed;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return true;
  } catch {
    return false;
  }
}

export function printHtmlViaHiddenFrame(html: string): boolean {
  if (typeof document === "undefined") return false;
  try {
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.setAttribute("aria-hidden", "true");
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!frameDoc) {
      document.body.removeChild(iframe);
      return false;
    }

    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();

    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
          }
        }, 1000);
      }
    };

    if (frameDoc.readyState === "complete") {
      window.setTimeout(triggerPrint, 200);
    } else {
      iframe.onload = () => window.setTimeout(triggerPrint, 200);
    }
    return true;
  } catch {
    return false;
  }
}
