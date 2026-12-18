window.GLASharing = (() => {
  function encodeData(selections) {
    const bytes = new TextEncoder().encode(JSON.stringify(window.GLASelection.sanitize(selections)));
    let binary = "";
    bytes.forEach(byte => { binary += String.fromCharCode(byte); });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodeData(encoded) {
    const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(normalized);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return window.GLASelection.sanitize(JSON.parse(new TextDecoder().decode(bytes)));
  }

  function readUrl() {
    const encoded = new URL(location.href).searchParams.get("data");
    if (!encoded) return null;
    try {
      return decodeData(encoded);
    } catch {
      return null;
    }
  }

  function readTarget() {
    const targetId = new URL(location.href).searchParams.get("wanted");
    return window.GLA_WANTEDS.some(wanted => wanted.id === targetId) ? targetId : null;
  }

  function createUrl(selections, targetWantedId = null) {
    const url = new URL(location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("data", encodeData(selections));
    if (targetWantedId && window.GLA_WANTEDS.some(wanted => wanted.id === targetWantedId)) {
      url.searchParams.set("wanted", targetWantedId);
    }
    return url.toString();
  }

  async function copy(selections, targetWantedId = null) {
    const url = createUrl(selections, targetWantedId);
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
    } else {
      const input = document.createElement("textarea");
      input.value = url;
      input.setAttribute("readonly", "");
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      input.remove();
    }
    return url;
  }

  async function nativeShare(selections, targetWantedId = null) {
    if (!navigator.share) return false;
    await navigator.share({
      title: "GLA Wanted Team Builder",
      text: "Confira minhas equipes para os Wanteds.",
      url: createUrl(selections, targetWantedId)
    });
    return true;
  }

  return { encodeData, decodeData, readUrl, readTarget, createUrl, copy, nativeShare };
})();
