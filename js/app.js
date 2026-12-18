(() => {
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
  const linkedSelections = window.GLASharing.readUrl();
  const sharedWantedId = window.GLASharing.readTarget();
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
  if (linkedSelections && !sharedWantedId) {
    window.GLASharing.updateUrl(selections);
  }

  notes = window.GLASelection.loadNotes(selections);
  notes = window.GLASelection.saveNotes(notes, selections);

  const wantedGrid = document.querySelector("#wantedGrid");
  const usedCharactersPanel = document.querySelector("#usedCharactersPanel");
  const usedCharacterList = document.querySelector("#usedCharacterList");
  const characterGrid = document.querySelector("#characterGrid");
  const wantedView = document.querySelector("#wantedView");
  const builderView = document.querySelector("#builderView");
  const wantedSearch = document.querySelector("#wantedSearch");
  const characterSearch = document.querySelector("#characterSearch");
  const tierFilter = document.querySelector("#tierFilter");
  const usageLimitToggle = document.querySelector("#usageLimitToggle");
  const noteDialog = document.querySelector("#characterNoteDialog");
  const noteForm = document.querySelector("#characterNoteForm");
  const noteHeading = document.querySelector("#characterNoteHeading");
  const noteText = document.querySelector("#characterNoteText");
  const deleteNoteButton = document.querySelector("#deleteCharacterNote");
  let editingNote = null;
  let usedResetTimer = null;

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
    const targetWantedId = shareTargetWantedId === activeWantedId ? shareTargetWantedId : null;
    window.GLASharing.updateUrl(selections, targetWantedId);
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
              ${selected.length ? `${selected.length} ${selected.length === 1 ? "personagem selecionado" : "personagens selecionados"}` : "Sem seleção"}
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
        ? "Todos os personagens encontrados já estão na equipe."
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
    const selectedIds = selections[wanted.id] || [];
    const count = document.querySelector("#selectedPanelCount");
    const list = document.querySelector("#selectedCharacterList");
    const panel = document.querySelector("#selectedPanel");
    count.textContent = String(selectedIds.length);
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
      const note = notes[wanted.id] && notes[wanted.id][character.id] || "";
      const usedAction = isUsed ? "Marcar como disponível novamente" : "Marcar como usado";
      return `
        <div class="selected-character-chip ${isUsed ? "used" : ""} ${note ? "has-note" : ""}" data-selected-character="${character.id}">
          <button class="selected-character-toggle" type="button" aria-pressed="${isUsed}"
            aria-label="${usedAction}: ${escapeHtml(character.name)} nesta semana" title="${usedAction} nesta semana">
            <img src="./${escapeHtml(character.image)}" alt="">
            <span class="selected-character-name">${escapeHtml(character.name)}</span>
            <span class="character-used-overlay" aria-hidden="true">×</span>
          </button>
          <button class="selected-character-note-button ${note ? "has-note" : ""}" type="button"
            aria-label="${note ? "Editar nota de" : "Adicionar nota para"} ${escapeHtml(character.name)}"
            title="${note ? "Editar nota" : "Adicionar nota"}">✎</button>
          <button class="selected-character-remove" type="button" aria-label="Remover ${escapeHtml(character.name)}" title="Remover da equipe">×</button>
          ${note ? `<div class="selected-character-note-preview" title="${escapeHtml(note)}">${escapeHtml(note)}</div>` : ""}
        </div>`;
    }).join("");
  }

  function openCharacterNote(characterId) {
    const wanted = wantedById(activeWantedId);
    const character = characterById(characterId);
    if (!wanted || !character) return;
    editingNote = { wantedId: wanted.id, characterId };
    noteHeading.textContent = character.name;
    noteText.value = notes[wanted.id] && notes[wanted.id][characterId] || "";
    deleteNoteButton.classList.toggle("hidden", !noteText.value.trim());
    noteDialog.showModal();
    noteText.focus();
  }

  function saveCharacterNote() {
    if (!editingNote) return;
    const { wantedId, characterId } = editingNote;
    const viewport = captureCharacterGridViewport();
    const note = noteText.value.trim();
    notes = window.GLASelection.setNote(notes, wantedId, characterId, note);
    notes = window.GLASelection.saveNotes(notes, selections);
    noteDialog.close();
    editingNote = null;
    renderSelectedCharacters(wantedById(wantedId));
    restoreCharacterGridViewport(viewport);
    showToast(note ? "Nota salva neste Wanted." : "Nota removida deste Wanted.");
  }

  function openWanted(wantedId) {
    activeWantedId = wantedId;
    const wanted = wantedById(wantedId);
    const image = characterById(wanted.characterId);
    document.querySelector("#builderHero").innerHTML = `
      <img src="./${escapeHtml(image ? image.image : "")}" alt="${escapeHtml(wanted.name)}">
      <div>
        <p class="eyebrow">Wanted alvo</p>
        <h2>${escapeHtml(wanted.name)}</h2>
        <p>Escolha os personagens que deseja levar para este confronto.</p>
        <button class="wanted-share-button" id="shareWantedButton" type="button"
          title="Copiar um link contendo somente as escolhas deste Wanted">
          <span aria-hidden="true">↗</span> Compartilhar apenas este Wanted
        </button>
      </div>`;
    characterSearch.value = "";
    tierFilter.value = "all";
    wantedView.classList.add("hidden");
    builderView.classList.remove("hidden");
    document.querySelector("#shareWantedButton").addEventListener("click", shareCurrentWanted);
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
    if (!wasSelected) characterSearch.value = "";
    if (wasSelected) notes = window.GLASelection.setNote(notes, wanted.id, characterId, "");
    notes = window.GLASelection.saveNotes(notes, selections);
    updateShareUrl();
    renderCharacters(true);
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
    if (!wantedSelections.length) {
      showToast("Selecione ao menos um personagem para compartilhar este Wanted.");
      return;
    }
    try {
      await window.GLASharing.copy({ [activeWantedId]: wantedSelections }, activeWantedId);
      showToast("Link somente deste Wanted copiado!");
    } catch {
      showToast("Não foi possível copiar o link deste Wanted.");
    }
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
  document.querySelector("#selectedCharacterList").addEventListener("click", event => {
    if (!activeWantedId) return;
    const chip = event.target.closest("[data-selected-character]");
    if (!chip) return;
    const characterId = chip.dataset.selectedCharacter;
    if (event.target.closest(".selected-character-note-button")) {
      openCharacterNote(characterId);
    } else if (event.target.closest(".selected-character-remove")) {
      toggleCharacter(characterId);
    } else if (event.target.closest(".selected-character-toggle")) {
      toggleCharacterUsed(characterId);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshUsedCharacters();
  });
  noteForm.addEventListener("submit", event => {
    event.preventDefault();
    saveCharacterNote();
  });
  noteDialog.addEventListener("close", () => { editingNote = null; });
  document.querySelector("#cancelCharacterNote").addEventListener("click", () => noteDialog.close());
  deleteNoteButton.addEventListener("click", () => {
    noteText.value = "";
    saveCharacterNote();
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
    notes = window.GLASelection.saveNotes({}, selections);
    renderWanteds();
    updateShareUrl();
    if (activeWantedId) renderCharacters(true);
    showToast("Todas as seleções foram removidas.");
  });

  document.querySelector("#copyButton").addEventListener("click", async () => {
    try {
      await window.GLASharing.copy(selections);
      showToast("Link copiado para a área de transferência!");
    } catch {
      showToast("Não foi possível copiar o link.");
    }
  });

  document.querySelector("#nativeShareButton").addEventListener("click", async () => {
    if (!navigator.share) {
      showToast("Compartilhamento nativo não disponível.");
      return;
    }
    try {
      await window.GLASharing.nativeShare(selections);
      showToast("Compartilhamento enviado!");
    } catch (error) {
      if (error.name !== "AbortError") showToast("Não foi possível compartilhar.");
    }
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
  if (sharedWantedId) openWanted(sharedWantedId);
})();
