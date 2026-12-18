(async () => {
  const THEME_STORAGE_KEY = "gla-theme-v1";
  const themeToggleButton = document.querySelector("#themeToggleButton");
  const themeToggleIcon = themeToggleButton.querySelector(".theme-toggle-icon");
  const themeToggleLabel = themeToggleButton.querySelector(".button-label");
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  document.documentElement.dataset.theme = localStorage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark";

  function renderThemeToggle() {
    const isDark = document.documentElement.dataset.theme === "dark";
    themeToggleButton.setAttribute("aria-pressed", String(isDark));
    themeToggleButton.title = isDark ? "Ativar tema claro" : "Ativar tema escuro";
    themeToggleIcon.textContent = isDark ? "☼" : "☾";
    themeToggleLabel.textContent = isDark ? "Tema claro" : "Tema escuro";
    themeColorMeta.setAttribute("content", isDark ? "#0b3549" : "#74c6e4");
  }

  const wanteds = window.GLA_WANTEDS;
  const characters = window.GLA_CHARACTERS;
  let sharedLinkError = null;
  const remoteSharedConfig = await window.GLASharing.readShareFromUrl().catch(error => {
    sharedLinkError = error;
    console.error("Could not load the shared configuration.", error);
    return null;
  });
  const linkedSelections = remoteSharedConfig
    ? remoteSharedConfig.selections
    : window.GLASharing.readUrl();
  const sharedWantedId = remoteSharedConfig
    ? remoteSharedConfig.targetWantedId
    : window.GLASharing.readTarget();
  let selections = window.GLASelection.load();
  const usedCharacters = window.GLASelection.loadUsed();
  let uniqueCharacterUsage = window.GLASelection.loadUniqueUsage();
  let notes;
  let activeWantedId = null;
  let shareTargetWantedId = sharedWantedId;
  let wantedFilter = "all";

  if (linkedSelections && sharedWantedId) {
    const sharedTeam = linkedSelections[sharedWantedId] || [];
    if (sharedTeam.length) selections[sharedWantedId] = sharedTeam;
    else delete selections[sharedWantedId];
    window.GLASelection.save(selections);
  } else if (linkedSelections) {
    selections = linkedSelections;
    window.GLASelection.save(selections);
  }

  notes = window.GLASelection.loadNotes(selections);
  const linkedNotes = remoteSharedConfig
    ? remoteSharedConfig.notes
    : await window.GLASharing.readNotesFromUrl(selections);
  if (linkedNotes !== null) {
    if (sharedWantedId) {
      const mergedNotes = {
        characters: { ...notes.characters },
        wanteds: { ...notes.wanteds }
      };
      delete mergedNotes.characters[sharedWantedId];
      delete mergedNotes.wanteds[sharedWantedId];
      if (linkedNotes.characters[sharedWantedId]) {
        mergedNotes.characters[sharedWantedId] = linkedNotes.characters[sharedWantedId];
      }
      if (linkedNotes.wanteds[sharedWantedId]) {
        mergedNotes.wanteds[sharedWantedId] = linkedNotes.wanteds[sharedWantedId];
      }
      notes = mergedNotes;
    } else {
      notes = linkedNotes;
    }
  }
  notes = window.GLASelection.saveNotes(notes, selections);

  let featured = window.GLASelection.loadFeatured(selections);
  if (remoteSharedConfig) {
    if (sharedWantedId) {
      const mergedFeatured = { ...featured };
      delete mergedFeatured[sharedWantedId];
      if (remoteSharedConfig.featured[sharedWantedId]) {
        mergedFeatured[sharedWantedId] = remoteSharedConfig.featured[sharedWantedId];
      }
      featured = mergedFeatured;
    } else {
      featured = remoteSharedConfig.featured;
    }
  }
  featured = window.GLASelection.saveFeatured(featured, selections);

  const wantedGrid = document.querySelector("#wantedGrid");
  const usedCharactersPanel = document.querySelector("#usedCharactersPanel");
  const usedCharacterList = document.querySelector("#usedCharacterList");
  const characterGrid = document.querySelector("#characterGrid");
  const selectedCharacterList = document.querySelector("#selectedCharacterList");
  const clearPoolButton = document.querySelector("#clearPoolButton");
  const noteTooltip = document.querySelector("#noteTooltip");
  const wantedView = document.querySelector("#wantedView");
  const builderView = document.querySelector("#builderView");
  const wantedSearch = document.querySelector("#wantedSearch");
  const characterSearch = document.querySelector("#characterSearch");
  const tierFilter = document.querySelector("#tierFilter");
  const usageLimitToggle = document.querySelector("#usageLimitToggle");
  const noteDialog = document.querySelector("#characterNoteDialog");
  const noteForm = document.querySelector("#characterNoteForm");
  const noteContext = document.querySelector("#characterNoteContext");
  const noteHeading = document.querySelector("#characterNoteHeading");
  const noteDescription = document.querySelector("#characterNoteDescription");
  const noteText = document.querySelector("#characterNoteText");
  const deleteNoteButton = document.querySelector("#deleteCharacterNote");
  let editingNote = null;
  let usedResetTimer = null;
  let activeNoteTooltipTarget = null;
  let shareUpdateTimer = null;
  let shareUpdateRevision = 0;
  let shareUpdateInProgress = false;
  let shareUpdatePending = false;

  function characterById(id) {
    return characters.find(character => character.id === id);
  }

  function wantedById(id) {
    return wanteds.find(wanted => wanted.id === id);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;"
    })[char]);
  }

  function updateProgress() {
    const configured = wanteds.filter(wanted => (selections[wanted.id] || []).length).length;
    document.querySelector("#progressValue").textContent = `${configured}/${wanteds.length}`;
    document.querySelector("#progressBar").style.width = `${(configured / wanteds.length) * 100}%`;
  }

  function renderUsageLimitToggle() {
    usageLimitToggle.classList.toggle("active", uniqueCharacterUsage);
    usageLimitToggle.setAttribute("aria-pressed", String(uniqueCharacterUsage));
    usageLimitToggle.textContent = `Uso único: ${uniqueCharacterUsage ? "ativado" : "desativado"}`;
  }

  function captureCharacterGridViewport() {
    const rect = characterGrid.getBoundingClientRect();
    return {
      top: rect.top,
      visible: rect.top < window.innerHeight && rect.bottom > 0
    };
  }

  function restoreCharacterGridViewport(viewport) {
    if (!viewport || !viewport.visible) return;
    const shift = characterGrid.getBoundingClientRect().top - viewport.top;
    if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: "instant" });
  }

  function updateShareUrl() {
    if (!window.GLASharing.isApiConfigured()) return;
    shareUpdateRevision += 1;
    const revision = shareUpdateRevision;
    clearTimeout(shareUpdateTimer);
    shareUpdateTimer = setTimeout(() => persistShareUrl(revision), 500);
  }

  async function persistShareUrl(revision) {
    shareUpdateTimer = null;
    if (revision !== shareUpdateRevision) return;
    if (shareUpdateInProgress) {
      shareUpdatePending = true;
      return;
    }

    shareUpdateInProgress = true;
    const isTargetShare = Boolean(shareTargetWantedId) && shareTargetWantedId === activeWantedId;
    const targetWantedId = isTargetShare ? shareTargetWantedId : null;
    const sharedSelections = JSON.parse(JSON.stringify(isTargetShare
      ? { [activeWantedId]: selections[activeWantedId] || [] }
      : selections));
    const sharedNotes = JSON.parse(JSON.stringify(isTargetShare
      ? notesForWanted(activeWantedId)
      : notes));
    const sharedFeatured = JSON.parse(JSON.stringify(isTargetShare
      ? featuredForWanted(activeWantedId)
      : featured));
    try {
      await window.GLASharing.updateUrl(sharedSelections, targetWantedId, sharedNotes, sharedFeatured);
    } catch (error) {
      console.error("Could not update the share link.", error);
      if (revision === shareUpdateRevision) showToast(shareErrorMessage(error));
    } finally {
      shareUpdateInProgress = false;
      if (shareUpdatePending || revision !== shareUpdateRevision) {
        shareUpdatePending = false;
        if (!shareUpdateTimer) {
          const nextRevision = shareUpdateRevision;
          shareUpdateTimer = setTimeout(() => persistShareUrl(nextRevision), 0);
        }
      }
    }
  }

  function shareErrorMessage(error) {
    if (error.code === "SHARE_API_NOT_CONFIGURED") {
      return "Configure a URL da API de compartilhamento em js/share-config.js.";
    }
    if (error.status === 404) return "Este compartilhamento não foi encontrado.";
    if (error.code === "SHARE_API_TIMEOUT") return "A API de compartilhamento demorou para responder.";
    return "Não foi possível concluir o compartilhamento. Tente novamente.";
  }

  function notesForWanted(wantedId) {
    return {
      characters: notes.characters[wantedId]
        ? { [wantedId]: notes.characters[wantedId] }
        : {},
      wanteds: notes.wanteds[wantedId]
        ? { [wantedId]: notes.wanteds[wantedId] }
        : {}
    };
  }

  function featuredForWanted(wantedId) {
    return featured[wantedId] ? { [wantedId]: featured[wantedId] } : {};
  }

  function renderWanteds() {
    const search = wantedSearch.value.trim().toLowerCase();
    const visible = wanteds.filter(wanted => {
      const count = (selections[wanted.id] || []).length;
      if (wantedFilter === "selected" && !count) return false;
      if (wantedFilter === "empty" && count) return false;
      return wanted.name.toLowerCase().includes(search);
    }).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

    wantedGrid.innerHTML = visible.map(wanted => {
      const image = characterById(wanted.characterId);
      const selected = selections[wanted.id] || [];
      const minis = selected.slice(0, 4).map(id => {
        const character = characterById(id);
        return character ? `<img class="mini-avatar" src="./${escapeHtml(character.image)}" alt="" loading="lazy">` : "";
      }).join("");
      return `
        <button class="wanted-card ${selected.length ? "selected" : ""}" type="button" data-wanted-id="${wanted.id}">
          <div class="wanted-image-wrap">
            <img src="./${escapeHtml(image ? image.image : "")}" alt="${escapeHtml(wanted.name)}" loading="lazy">
          </div>
          <div class="wanted-info">
            <strong>${escapeHtml(wanted.name)}</strong>
            <span class="selection-count ${selected.length ? "has-selection" : ""}">
              ${selected.length ? `${selected.length} ${selected.length === 1 ? "personagem na pool" : "personagens na pool"}` : "Pool vazia"}
            </span>
          </div>
          <div class="mini-avatars">${minis}</div>
        </button>`;
    }).join("");

    if (!visible.length) {
      wantedGrid.innerHTML = `<p style="grid-column:1/-1;color:var(--muted);padding:30px 0">Nenhum Wanted encontrado.</p>`;
    }
    updateProgress();
  }

  function renderUsedCharacters() {
    const charactersUsed = [...usedCharacters]
      .map(characterById)
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    usedCharactersPanel.classList.toggle("hidden", !charactersUsed.length);
    usedCharacterList.innerHTML = charactersUsed.map(character => `
      <li class="used-character-chip">
        <span class="used-character-avatar">
          <img src="./${escapeHtml(character.image)}" alt="">
          <span class="used-character-mark" aria-hidden="true">×</span>
        </span>
        <span class="used-character-name">${escapeHtml(character.name)}</span>
      </li>`).join("");
  }

  function renderCharacters(preserveViewport = false) {
    if (!activeWantedId) return;
    const wanted = wantedById(activeWantedId);
    const search = characterSearch.value.trim().toLowerCase();
    const tier = tierFilter.value;
    const selected = new Set(selections[wanted.id] || []);
    const characterGrid = document.querySelector("#characterGrid");
    const viewport = preserveViewport ? captureCharacterGridViewport() : null;
    const matches = characters.filter(character => {
      if (tier !== "all" && character.tier !== tier) return false;
      return character.name.toLowerCase().includes(search);
    });
    const reservedByOtherWanted = uniqueCharacterUsage
      ? new Set(Object.entries(selections)
        .filter(([wantedId]) => wantedId !== activeWantedId)
        .flatMap(([, characterIds]) => characterIds))
      : new Set();
    const availableMatches = matches.filter(character => !reservedByOtherWanted.has(character.id));
    const visible = availableMatches.filter(character => !selected.has(character.id))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    const selectedMatchCount = availableMatches.length - visible.length;
    const reservedSlots = Array.from({ length: selectedMatchCount }, () =>
      `<span class="character-placeholder" aria-hidden="true"></span>`).join("");

    document.querySelector("#selectorCount").textContent =
      `${visible.length} ${visible.length === 1 ? "disponível" : "disponíveis"}`;
    characterGrid.innerHTML = visible.map(character => {
      const tierName = character.tier.charAt(0).toUpperCase() + character.tier.slice(1);
      return `
        <button class="character-card tier-${escapeHtml(character.tier)}" type="button"
          data-character-id="${character.id}">
          <span class="character-tier">${escapeHtml(tierName)}</span>
          <img src="./${escapeHtml(character.image)}" alt="${escapeHtml(character.name)}" loading="lazy">
          <span class="character-name">${escapeHtml(character.name)}</span>
        </button>`;
    }).join("") + reservedSlots;
    if (!visible.length) {
      const message = availableMatches.length
        ? "Todos os personagens encontrados já estão nesta pool."
        : matches.length && uniqueCharacterUsage
          ? "Os personagens encontrados já estão reservados em outros Wanteds."
          : "Nenhum personagem encontrado com esses filtros.";
      characterGrid.innerHTML = availableMatches.length
        ? `<p class="character-empty-overlay">${message}</p>${reservedSlots}`
        : `<p class="character-empty">${message}</p>`;
    }
    renderSelectedCharacters(wanted);
    restoreCharacterGridViewport(viewport);
  }

  function renderSelectedCharacters(wanted) {
    hideNoteTooltip();
    const selectedIds = selections[wanted.id] || [];
    const list = document.querySelector("#selectedCharacterList");
    const panel = document.querySelector("#selectedPanel");
    if (!selectedIds.length) {
      panel.classList.add("hidden");
      list.innerHTML = "";
      return;
    }
    panel.classList.remove("hidden");
    list.innerHTML = selectedIds.map(characterId => {
      const character = characterById(characterId);
      if (!character) return "";
      const isUsed = usedCharacters.has(character.id);
      const isFeatured = featured[wanted.id] === character.id;
      const note = window.GLASelection.getCharacterNote(notes, wanted.id, character.id);
      const usedAction = isUsed ? "Marcar como disponível novamente" : "Marcar como usado";
      return `
        <div class="selected-character-chip ${isUsed ? "used" : ""} ${isFeatured ? "featured" : ""} ${note ? "has-note" : ""}" data-selected-character="${character.id}">
          <button class="selected-character-toggle" type="button" aria-pressed="${isUsed}"
            aria-label="${usedAction}: ${escapeHtml(character.name)} nesta semana" title="${usedAction} nesta semana">
            <img src="./${escapeHtml(character.image)}" alt="">
            <span class="selected-character-name">${escapeHtml(character.name)}</span>
            <span class="character-used-overlay" aria-hidden="true">×</span>
            ${isFeatured ? `<span class="selected-character-featured-badge" aria-hidden="true">Melhor Pick</span>` : ""}
          </button>
          <button class="selected-character-note-button ${note ? "has-note" : ""}" type="button"
            aria-label="${note ? "Editar nota de" : "Adicionar nota para"} ${escapeHtml(character.name)}"
            title="${note ? "Editar nota" : "Adicionar nota"}">✎</button>
          <button class="selected-character-featured-button ${isFeatured ? "is-featured" : ""}" type="button"
            aria-pressed="${isFeatured}"
            aria-label="${isFeatured ? "Remover melhor pick de" : "Marcar como melhor pick"} ${escapeHtml(character.name)} para ${escapeHtml(wanted.name)}"
            title="${isFeatured ? "Melhor pick para" : "Marcar como melhor pick para"} ${escapeHtml(wanted.name)}">${isFeatured ? "★" : "☆"}</button>
          <button class="selected-character-remove" type="button" aria-label="Remover ${escapeHtml(character.name)}" title="Remover da pool">×</button>
          ${note ? `<div class="selected-character-note-preview" tabindex="0" role="note"
            aria-label="Nota completa de ${escapeHtml(character.name)}: ${escapeHtml(note)}"
            data-note-tooltip="${escapeHtml(note)}">${escapeHtml(note)}</div>` : ""}
        </div>`;
    }).join("");
  }

  function positionNoteTooltip(target) {
    const targetRect = target.getBoundingClientRect();
    const tooltipRect = noteTooltip.getBoundingClientRect();
    const margin = 12;
    const gap = 10;
    const above = targetRect.top - tooltipRect.height - gap;
    const below = targetRect.bottom + gap;
    const maxTop = window.innerHeight - tooltipRect.height - margin;
    const top = above >= margin
      ? above
      : below <= maxTop
        ? below
        : Math.max(margin, Math.min(above, maxTop));
    const left = Math.max(
      margin,
      Math.min(
        targetRect.left + (targetRect.width - tooltipRect.width) / 2,
        window.innerWidth - tooltipRect.width - margin
      )
    );
    noteTooltip.style.left = `${left}px`;
    noteTooltip.style.top = `${top}px`;
  }

  function showNoteTooltip(target) {
    const note = target.dataset.noteTooltip;
    if (!note) return;
    activeNoteTooltipTarget = target;
    noteTooltip.textContent = note;
    noteTooltip.style.left = "0px";
    noteTooltip.style.top = "0px";
    noteTooltip.classList.add("visible");
    noteTooltip.setAttribute("aria-hidden", "false");
    positionNoteTooltip(target);
  }

  function hideNoteTooltip(target) {
    if (target && activeNoteTooltipTarget !== target) return;
    activeNoteTooltipTarget = null;
    noteTooltip.classList.remove("visible");
    noteTooltip.setAttribute("aria-hidden", "true");
  }

  function openCharacterNote(characterId) {
    const wanted = wantedById(activeWantedId);
    const character = characterById(characterId);
    if (!wanted || !character) return;
    editingNote = { type: "character", wantedId: wanted.id, characterId };
    noteContext.textContent = "Nota deste personagem";
    noteHeading.textContent = character.name;
    noteDescription.textContent = "Esta nota fica salva apenas neste Wanted e será incluída no link compartilhado.";
    noteText.value = window.GLASelection.getCharacterNote(notes, wanted.id, characterId);
    deleteNoteButton.classList.toggle("hidden", !noteText.value.trim());
    noteDialog.showModal();
    noteText.focus();
  }

  function openWantedNote() {
    const wanted = wantedById(activeWantedId);
    if (!wanted) return;
    editingNote = { type: "wanted", wantedId: wanted.id };
    noteContext.textContent = "Nota deste Wanted";
    noteHeading.textContent = wanted.name;
    noteDescription.textContent = "Esta nota fica salva neste Wanted mesmo sem personagens selecionados e será incluída no link compartilhado.";
    noteText.value = window.GLASelection.getWantedNote(notes, wanted.id);
    deleteNoteButton.classList.toggle("hidden", !noteText.value.trim());
    noteDialog.showModal();
    noteText.focus();
  }

  function saveNote() {
    if (!editingNote) return;
    const { type, wantedId, characterId } = editingNote;
    const viewport = captureCharacterGridViewport();
    const note = noteText.value.trim();
    notes = type === "wanted"
      ? window.GLASelection.setWantedNote(notes, wantedId, note)
      : window.GLASelection.setNote(notes, wantedId, characterId, note);
    notes = window.GLASelection.saveNotes(notes, selections);
    noteDialog.close();
    editingNote = null;
    if (type === "character") renderSelectedCharacters(wantedById(wantedId));
    else renderWantedNote(wantedById(wantedId));
    restoreCharacterGridViewport(viewport);
    updateShareUrl();
    showToast(note ? "Nota salva e incluída no link." : "Nota removida.");
  }

  function renderWantedNote(wanted) {
    const button = document.querySelector("#wantedNoteButton");
    const display = document.querySelector("#wantedNoteDisplay");
    const displayText = document.querySelector("#wantedNoteDisplayText");
    if (!wanted) return;
    const hasNote = Boolean(window.GLASelection.getWantedNote(notes, wanted.id));
    if (button) {
      button.classList.toggle("has-note", hasNote);
      button.innerHTML = `<span aria-hidden="true">✎</span> ${hasNote ? "Editar nota do Wanted" : "Adicionar nota ao Wanted"}`;
      button.title = hasNote ? "Editar a nota deste Wanted" : "Adicionar uma nota para este Wanted";
      button.setAttribute("aria-label", button.title);
    }
    if (display && displayText) {
      displayText.textContent = window.GLASelection.getWantedNote(notes, wanted.id);
      display.classList.toggle("hidden", !hasNote);
    }
  }

  function openWanted(wantedId) {
    activeWantedId = wantedId;
    const wanted = wantedById(wantedId);
    const image = characterById(wanted.characterId);
    document.querySelector("#builderHero").innerHTML = `
      <img src="./${escapeHtml(image ? image.image : "")}" alt="${escapeHtml(wanted.name)}">
      <div>
        <p class="eyebrow">Oponente · luta 1v1</p>
        <h2>${escapeHtml(wanted.name)}</h2>
        <p class="builder-hero-copy">Marque os personagens que você tem disponíveis para este duelo.</p>
        <div class="wanted-hero-actions">
          <button class="wanted-share-button wanted-note-button" id="wantedNoteButton" type="button"></button>
          <button class="wanted-share-button" id="shareWantedButton" type="button"
            title="Copiar um link contendo somente as escolhas deste Wanted">
            <span aria-hidden="true">↗</span> Compartilhar apenas este Wanted
          </button>
        </div>
        <aside class="wanted-note-display hidden" id="wantedNoteDisplay" role="note"
          aria-label="Nota deste Wanted">
          <strong>Nota do Wanted</strong>
          <p id="wantedNoteDisplayText"></p>
        </aside>
      </div>`;
    characterSearch.value = "";
    tierFilter.value = "all";
    wantedView.classList.add("hidden");
    builderView.classList.remove("hidden");
    document.querySelector("#shareWantedButton").addEventListener("click", shareCurrentWanted);
    document.querySelector("#wantedNoteButton").addEventListener("click", openWantedNote);
    renderWantedNote(wanted);
    renderCharacters();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeBuilder() {
    builderView.classList.add("hidden");
    wantedView.classList.remove("hidden");
    activeWantedId = null;
    shareTargetWantedId = null;
    renderWanteds();
    updateShareUrl();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function toggleCharacter(characterId) {
    const wanted = wantedById(activeWantedId);
    const wasSelected = (selections[wanted.id] || []).includes(characterId);
    selections = window.GLASelection.toggle(selections, wanted.id, characterId);
    window.GLASelection.save(selections);
    featured = window.GLASelection.saveFeatured(featured, selections);
    if (!wasSelected) characterSearch.value = "";
    if (wasSelected) notes = window.GLASelection.setNote(notes, wanted.id, characterId, "");
    notes = window.GLASelection.saveNotes(notes, selections);
    updateShareUrl();
    renderCharacters(true);
  }

  function clearCurrentPool() {
    const wanted = wantedById(activeWantedId);
    if (!wanted || !(selections[wanted.id] || []).length) return;

    delete selections[wanted.id];
    window.GLASelection.save(selections);
    notes = window.GLASelection.saveNotes(notes, selections);
    featured = window.GLASelection.saveFeatured(featured, selections);
    renderWanteds();
    updateShareUrl();
    renderCharacters(true);
    showToast(`Pool de ${wanted.name} limpa.`);
  }

  function toggleFeaturedCharacter(characterId) {
    const wanted = wantedById(activeWantedId);
    if (!wanted) return;
    featured = window.GLASelection.toggleFeatured(featured, wanted.id, characterId);
    featured = window.GLASelection.saveFeatured(featured, selections);
    renderSelectedCharacters(wanted);
    updateShareUrl();
    showToast(featured[wanted.id] === characterId
      ? `${characterById(characterId).name} marcado como melhor pick para ${wanted.name}.`
      : `Melhor pick removido de ${wanted.name}.`);
  }

  function toggleCharacterUsed(characterId) {
    const character = characterById(characterId);
    if (!character) return;
    refreshUsedCharacters();
    if (usedCharacters.has(characterId)) usedCharacters.delete(characterId);
    else usedCharacters.add(characterId);
    window.GLASelection.saveUsed(usedCharacters);
    renderSelectedCharacters(wantedById(activeWantedId));
    renderUsedCharacters();
    showToast(usedCharacters.has(characterId)
      ? `${character.name} marcado como usado nesta semana.`
      : `${character.name} marcado como disponível novamente.`);
  }

  function showToast(message) {
    const toast = document.querySelector("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove("show"), 2400);
  }

  async function withBusyButton(button, action) {
    if (!button || button.disabled) return;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    try {
      await action();
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  }

  function refreshUsedCharacters() {
    const currentUsed = window.GLASelection.loadUsed();
    const changed = currentUsed.size !== usedCharacters.size ||
      [...usedCharacters].some(characterId => !currentUsed.has(characterId));
    if (!changed) return;
    usedCharacters.clear();
    currentUsed.forEach(characterId => usedCharacters.add(characterId));
    renderUsedCharacters();
    if (activeWantedId) renderSelectedCharacters(wantedById(activeWantedId));
  }

  function scheduleUsedReset() {
    clearTimeout(usedResetTimer);
    const resetAt = window.GLASelection.getNextUsedResetAt();
    usedResetTimer = setTimeout(() => {
      if (Date.now() >= resetAt) {
        const hadUsedCharacters = usedCharacters.size > 0;
        usedCharacters.clear();
        window.GLASelection.saveUsed(usedCharacters);
        renderUsedCharacters();
        if (activeWantedId) renderSelectedCharacters(wantedById(activeWantedId));
        if (hadUsedCharacters) showToast("A lista de personagens usados foi reiniciada.");
      }
      scheduleUsedReset();
    }, Math.max(0, resetAt - Date.now()));
  }

  async function shareCurrentWanted() {
    const wantedSelections = selections[activeWantedId] || [];
    const wantedNotes = notesForWanted(activeWantedId);
    if (!wantedSelections.length && !Object.keys(wantedNotes.wanteds).length &&
        !Object.keys(wantedNotes.characters).length) {
      showToast("Adicione uma seleção ou nota para compartilhar este Wanted.");
      return;
    }
    const button = document.querySelector("#shareWantedButton");
    await withBusyButton(button, async () => {
      try {
        await window.GLASharing.copy(
          { [activeWantedId]: wantedSelections },
          activeWantedId,
          wantedNotes,
          featuredForWanted(activeWantedId)
        );
        showToast("Link somente deste Wanted copiado!");
      } catch (error) {
        showToast(shareErrorMessage(error));
      }
    });
  }

  wantedGrid.addEventListener("click", event => {
    const card = event.target.closest("[data-wanted-id]");
    if (card) openWanted(card.dataset.wantedId);
  });
  usageLimitToggle.addEventListener("click", () => {
    uniqueCharacterUsage = !uniqueCharacterUsage;
    window.GLASelection.saveUniqueUsage(uniqueCharacterUsage);
    renderUsageLimitToggle();
    showToast(uniqueCharacterUsage
      ? "Uso único ativado. Personagens escolhidos ficam ocultos nos outros Wanteds; escolhas existentes foram mantidas."
      : "Uso único desativado. Os personagens voltam a ficar disponíveis em todos os Wanteds.");
  });
  themeToggleButton.addEventListener("click", () => {
    const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = nextTheme;
    localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    renderThemeToggle();
  });
  characterGrid.addEventListener("click", event => {
    const card = event.target.closest("[data-character-id]");
    if (card) toggleCharacter(card.dataset.characterId);
  });
  selectedCharacterList.addEventListener("click", event => {
    if (!activeWantedId) return;
    const chip = event.target.closest("[data-selected-character]");
    if (!chip) return;
    const characterId = chip.dataset.selectedCharacter;
    if (event.target.closest(".selected-character-featured-button")) {
      toggleFeaturedCharacter(characterId);
    } else if (event.target.closest(".selected-character-note-button")) {
      openCharacterNote(characterId);
    } else if (event.target.closest(".selected-character-remove")) {
      toggleCharacter(characterId);
    } else if (event.target.closest(".selected-character-toggle")) {
      toggleCharacterUsed(characterId);
    }
  });
  selectedCharacterList.addEventListener("pointerover", event => {
    const preview = event.target.closest(".selected-character-note-preview");
    if (!preview || preview.contains(event.relatedTarget)) return;
    showNoteTooltip(preview);
  });
  selectedCharacterList.addEventListener("pointerout", event => {
    const preview = event.target.closest(".selected-character-note-preview");
    if (!preview || preview.contains(event.relatedTarget) || noteTooltip.contains(event.relatedTarget)) return;
    if (document.activeElement !== preview) hideNoteTooltip(preview);
  });
  selectedCharacterList.addEventListener("focusin", event => {
    const preview = event.target.closest(".selected-character-note-preview");
    if (preview) showNoteTooltip(preview);
  });
  selectedCharacterList.addEventListener("focusout", event => {
    const preview = event.target.closest(".selected-character-note-preview");
    if (!preview || preview.contains(event.relatedTarget)) return;
    requestAnimationFrame(() => {
      if (document.activeElement !== preview && !preview.matches(":hover") && !noteTooltip.matches(":hover")) {
        hideNoteTooltip(preview);
      }
    });
  });
  noteTooltip.addEventListener("pointerleave", () => {
    const target = activeNoteTooltipTarget;
    if (target && document.activeElement !== target && !target.matches(":hover")) {
      hideNoteTooltip(target);
    }
  });
  window.addEventListener("scroll", event => {
    if (noteTooltip.contains(event.target)) return;
    if (activeNoteTooltipTarget === document.activeElement) {
      positionNoteTooltip(activeNoteTooltipTarget);
    } else {
      hideNoteTooltip();
    }
  }, true);
  window.addEventListener("resize", () => hideNoteTooltip());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshUsedCharacters();
  });
  noteForm.addEventListener("submit", event => {
    event.preventDefault();
    saveNote();
  });
  noteDialog.addEventListener("close", () => { editingNote = null; });
  document.querySelector("#cancelCharacterNote").addEventListener("click", () => noteDialog.close());
  deleteNoteButton.addEventListener("click", () => {
    noteText.value = "";
    saveNote();
  });
  document.querySelector("#backButton").addEventListener("click", closeBuilder);
  document.querySelector("#brandButton").addEventListener("click", closeBuilder);
  wantedSearch.addEventListener("input", renderWanteds);
  characterSearch.addEventListener("input", renderCharacters);
  tierFilter.addEventListener("change", renderCharacters);
  document.querySelectorAll(".filter-button").forEach(button => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".filter-button").forEach(item => item.classList.remove("active"));
      button.classList.add("active");
      wantedFilter = button.dataset.filter;
      renderWanteds();
    });
  });

  document.querySelector("#clearButton").addEventListener("click", () => {
    if (!Object.keys(selections).length) {
      showToast("Nenhuma seleção para limpar.");
      return;
    }
    selections = {};
    window.GLASelection.clear();
    notes = window.GLASelection.saveNotes(notes, selections);
    featured = window.GLASelection.saveFeatured({}, selections);
    renderWanteds();
    updateShareUrl();
    if (activeWantedId) renderCharacters(true);
    showToast("Todas as seleções foram removidas.");
  });
  clearPoolButton.addEventListener("click", clearCurrentPool);

  document.querySelector("#copyButton").addEventListener("click", async event => {
    const button = event.currentTarget;
    await withBusyButton(button, async () => {
      try {
        await window.GLASharing.copy(selections, null, notes, featured);
        showToast("Link copiado para a área de transferência!");
      } catch (error) {
        showToast(shareErrorMessage(error));
      }
    });
  });

  document.querySelector("#nativeShareButton").addEventListener("click", async event => {
    if (!navigator.share) {
      showToast("Compartilhamento nativo não disponível.");
      return;
    }
    const button = event.currentTarget;
    await withBusyButton(button, async () => {
      try {
        await window.GLASharing.nativeShare(selections, null, notes, featured);
        showToast("Compartilhamento enviado!");
      } catch (error) {
        if (error.name !== "AbortError") showToast(shareErrorMessage(error));
      }
    });
  });

  document.addEventListener("error", event => {
    if (event.target instanceof HTMLImageElement) {
      event.target.style.opacity = "0";
    }
  }, true);

  renderThemeToggle();
  renderUsageLimitToggle();
  renderWanteds();
  renderUsedCharacters();
  scheduleUsedReset();
  if (sharedLinkError) showToast(shareErrorMessage(sharedLinkError));
  if (sharedWantedId) openWanted(sharedWantedId);
})();
