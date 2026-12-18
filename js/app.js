(() => {
  const wanteds = window.GLA_WANTEDS;
  const characters = window.GLA_CHARACTERS;
  const linkedSelections = window.GLASharing.readUrl();
  const sharedWantedId = window.GLASharing.readTarget();
  let selections = window.GLASelection.load();
  const usedCharacters = window.GLASelection.loadUsed();
  let activeWantedId = null;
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

  const wantedGrid = document.querySelector("#wantedGrid");
  const characterGrid = document.querySelector("#characterGrid");
  const wantedView = document.querySelector("#wantedView");
  const builderView = document.querySelector("#builderView");
  const wantedSearch = document.querySelector("#wantedSearch");
  const characterSearch = document.querySelector("#characterSearch");
  const tierFilter = document.querySelector("#tierFilter");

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

  function renderCharacters(preserveViewport = false) {
    if (!activeWantedId) return;
    const wanted = wantedById(activeWantedId);
    const search = characterSearch.value.trim().toLowerCase();
    const tier = tierFilter.value;
    const selected = new Set(selections[wanted.id] || []);
    const characterGrid = document.querySelector("#characterGrid");
    const gridRectBefore = preserveViewport ? characterGrid.getBoundingClientRect() : null;
    const gridWasInViewport = gridRectBefore &&
      gridRectBefore.top < window.innerHeight &&
      gridRectBefore.bottom > 0;
    const matches = characters.filter(character => {
      if (tier !== "all" && character.tier !== tier) return false;
      return character.name.toLowerCase().includes(search);
    });
    const visible = matches.filter(character => !selected.has(character.id))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    const selectedMatchCount = matches.length - visible.length;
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
      const message = matches.length
        ? "Todos os personagens encontrados já estão na equipe."
        : "Nenhum personagem encontrado com esses filtros.";
      characterGrid.innerHTML = matches.length
        ? `<p class="character-empty-overlay">${message}</p>${reservedSlots}`
        : `<p class="character-empty">${message}</p>`;
    }
    renderSelectedCharacters(wanted);
    if (preserveViewport && gridWasInViewport) {
      const shift = characterGrid.getBoundingClientRect().top - gridRectBefore.top;
      if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: "instant" });
    }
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
      const usedAction = isUsed ? "Marcar como disponível novamente" : "Marcar como usado";
      return `
        <div class="selected-character-chip ${isUsed ? "used" : ""}" data-selected-character="${character.id}">
          <button class="selected-character-toggle" type="button" aria-pressed="${isUsed}"
            aria-label="${usedAction}: ${escapeHtml(character.name)} nesta semana" title="${usedAction} nesta semana">
            <img src="./${escapeHtml(character.image)}" alt="">
            <span class="selected-character-name">${escapeHtml(character.name)}</span>
            <span class="character-used-overlay" aria-hidden="true">×</span>
          </button>
          <button class="selected-character-remove" type="button" aria-label="Remover ${escapeHtml(character.name)}" title="Remover da equipe">×</button>
        </div>`;
    }).join("");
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
    renderWanteds();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function toggleCharacter(characterId) {
    const wanted = wantedById(activeWantedId);
    selections = window.GLASelection.toggle(selections, wanted.id, characterId);
    window.GLASelection.save(selections);
    renderCharacters(true);
  }

  function toggleCharacterUsed(characterId) {
    const character = characterById(characterId);
    if (!character) return;
    if (usedCharacters.has(characterId)) usedCharacters.delete(characterId);
    else usedCharacters.add(characterId);
    window.GLASelection.saveUsed(usedCharacters);
    renderSelectedCharacters(wantedById(activeWantedId));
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
  characterGrid.addEventListener("click", event => {
    const card = event.target.closest("[data-character-id]");
    if (card) toggleCharacter(card.dataset.characterId);
  });
  document.querySelector("#selectedCharacterList").addEventListener("click", event => {
    if (!activeWantedId) return;
    const chip = event.target.closest("[data-selected-character]");
    if (!chip) return;
    const characterId = chip.dataset.selectedCharacter;
    if (event.target.closest(".selected-character-remove")) {
      toggleCharacter(characterId);
    } else if (event.target.closest(".selected-character-toggle")) {
      toggleCharacterUsed(characterId);
    }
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
    renderWanteds();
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

  renderWanteds();
  if (sharedWantedId) openWanted(sharedWantedId);
})();
