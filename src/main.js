import '../style.css';
import { GamepadMenu } from './ui/GamepadMenu.js';
import { GamepadManager } from './input/GamepadManager.js';

import { TypingEngine } from './engine/TypingEngine.js';
import { Visualizer } from './ui/Visualizer.js';
import { CalibrationManager } from './ui/CalibrationManager.js';
import { SettingsManager } from './ui/SettingsManager.js';
import { logger } from './utils/DebugLogger.js';
import { BookManager } from './data/BookManager.js';
import { FocusManager } from './ui/FocusManager.js';

import { Gutter } from './ui/Gutter.js';
import { GutterMode } from './modes/GutterMode.js';
import { GridOverview } from './ui/GridOverview.js';
import { HistoryManager } from './data/HistoryManager.js';
import { EditorRenderer } from './ui/EditorRenderer.js';
import { RenamingMode } from './modes/RenamingMode.js';
import { EditorMode } from './modes/EditorMode.js';
import { VisualSelectMode } from './modes/VisualSelectMode.js';
import { OverviewMode } from './modes/OverviewMode.js';

import { InputRouter } from './input/InputRouter.js';
import { InputDebugOverlay } from './ui/InputDebugOverlay.js'; // Moved up
import { SpellChecker } from './spell/SpellChecker.js';
import { SpellcheckMenu } from './ui/SpellcheckMenu.js';
import { WordListEditMode } from './modes/WordListEditMode.js';
import { CheckingMode } from './modes/CheckingMode.js';
import { SearchMenu } from './ui/SearchMenu.js';
import { FindingMode } from './modes/FindingMode.js';
import { GameMenu } from './ui/GameMenu.js';
import { DebugMenu } from './ui/DebugMenu.js';
import { LevelSubmitModal } from './ui/LevelSubmitModal.js';
import { StoryCompleteModal } from './ui/StoryCompleteModal.js';
import { StorySolverGame } from './games/StorySolverGame.js';

document.querySelector('#app').innerHTML = `
  <div class="container">
    <div class="visualizer" id="visualizer-container">
        <div class="joystick" id="left-joy">
            <div class="stick-point"></div>
        </div>
        <div class="joystick" id="right-joy">
            <div class="stick-point"></div>
        </div>
    </div>

    <div id="grid-overview"></div>
    

    
    <div id="confirm-modal" class="modal-overlay" style="display: none; z-index: 200;">
        <div class="modal-content">
            <h2 id="confirm-title">Confirm</h2>
            <p id="confirm-message" style="margin-bottom: 2rem; color: #ccc; text-align: center;">Are you sure?</p>
            <div class="modal-footer"><i class="fa-solid fa-b icon-red"></i> Confirm&emsp;<i class="fa-solid fa-square-caret-right icon-grey"></i> <strong>Start</strong> to Cancel</div>
        </div>
    </div>

    <div id="gamepad-modal" class="modal-overlay" style="display: none; z-index: 151;">
        <div class="modal-content"></div>
    </div>

    <div class="editor-container">
        <div id="checking-gutter" class="checking-gutter" style="display: none;"></div>
        <div id="finding-gutter" class="finding-gutter checking-gutter" style="display: none;"></div>
        <div id="editor-view" class="custom-editor" tabindex="0"></div>
        <div id="checking-corrections-dropdown" class="checking-corrections-dropdown" style="display: none;"></div>
        <div id="autocomplete-dropdown" class="autocomplete-dropdown checking-corrections-dropdown" style="display: none;"></div>
    </div>

    <div class="bottom-bar" id="bottom-bar">
        <div id="mode-indicator"><i class="fa-solid fa-border-none"></i></div>
        <div id="case-indicator"><i class="fa-regular fa-circle"></i></div>
        <div id="search-mode-btn" class="settings-trigger search-mode-indicator" title="Search Menu"><i class="fa-solid fa-magnifying-glass"></i></div>
        <div id="check-mode-btn" class="settings-trigger check-mode-indicator" title="Spellcheck Menu" style="display: none;"><i class="fa-solid fa-circle-check"></i></div>
        <div id="game-connections-indicator" class="settings-trigger game-connections-indicator" title="Story Connections" style="display: none;"><i class="fa-solid fa-square-share-nodes"></i></div>
        <div class="header-actions">
            <div id="export-logs-btn" class="settings-trigger" title="Debug Menu"><i class="fa-solid fa-bug"></i></div>
            <div id="game-menu-btn" class="settings-trigger" title="Games"><i class="fa-brands fa-space-awesome"></i></div>
            <div id="gamepad-btn" class="settings-trigger" title="Controller Info"><i class="fa-solid fa-gamepad"></i></div>
            <div id="settings-btn" class="settings-trigger"><i class="fa-solid fa-gear"></i></div>
            <div id="help-btn" class="settings-trigger" title="Help"><i class="fa-solid fa-circle-question"></i></div>
            <div id="book-menu-btn" class="settings-trigger" title="Book Menu"><i class="fa-solid fa-book"></i></div>
        </div>
        <div id="notification-area"></div>
    </div>
    
    <div id="debug-status"></div>
  </div>
`

// Initialize Managers
const settingsManager = new SettingsManager(); // Keep this for config
const gamepadManager = new GamepadManager();
const typingEngine = new TypingEngine();
const spellChecker = new SpellChecker(
  typeof localStorage !== 'undefined' ? localStorage : null,
  () => bookManager.metadata?.writingSystem || typingEngine.currentMappingName || 'Latin'
);
// settingsManager.setTypingEngine(typingEngine); // Removed (Moved to BookMenu)
const editorRenderer = new EditorRenderer('editor-view', typingEngine, settingsManager, spellChecker);
const gamepadMenu = new GamepadMenu();
// --- DEBUG OVERLAY ---
const debugOverlay = new InputDebugOverlay(gamepadManager, typingEngine.mapper);

gamepadMenu.onCalibrate = () => {
  const modal = document.getElementById('calibration-modal');
  if (modal) {
    focusManager.setMode('CALIBRATION');
    calibrationManager.start();
  }
};

gamepadMenu.onDeadzoneChange = (val) => {
  gamepadManager.setDeadzone(val);
};

// Handle Connection Events for UI
const updateGamepadUI = (gp) => {
  const btn = document.getElementById('gamepad-btn');
  if (btn) {
    btn.classList.remove('shake', 'status-warning');
    btn.classList.add('status-success');
    setTimeout(() => btn.classList.remove('status-success'), 1000);
  }
  let gpName = gp.id.split('(')[0].trim()
  if (gpName.length > 20) {
    gpName = gpName.slice(0, 20) + '...';
  }
  showNotification(`🎮️ ${gpName}`, 2000);
  gamepadMenu.setGamepadInfo({ id: gp.id, index: gp.index });
};

gamepadManager.on('active-change', (gp) => {
  const mappingInfo = typingEngine.mapper.mappings.getMappingDescription(gp);
  logger.log('GAMEPAD', `UI active gamepad -> [${gp.index}] ${gp.id}`, {
    mappingInfo,
    focusMode: focusManager.mode,
    typingMode: typingEngine.state.mode,
    pendingChar: typingEngine.state.pendingChar
  });
  updateGamepadUI(gp);
});

gamepadManager.on('connect', (gp) => {
  const mappingInfo = typingEngine.mapper.mappings.getMappingDescription(gp);
  logger.log('GAMEPAD', `UI connect event [${gp.index}] ${gp.id}`, {
    isActive: gamepadManager.activeGamepadIndex === gp.index,
    mappingInfo
  });
});

gamepadManager.on('disconnect', (gp) => {
  const remainingCount = Object.keys(gamepadManager.controllers).length;
  logger.log('GAMEPAD', `UI disconnect event [${gp.index}] ${gp.id}`, {
    remainingCount,
    focusMode: focusManager.mode,
    typingMode: typingEngine.state.mode,
    pendingChar: typingEngine.state.pendingChar
  });
  if (remainingCount === 0) {
    if (typingEngine.state.lastInput) {
      typingEngine.state.lastInput = {
        ...typingEngine.state.lastInput,
        buttons: { dpad: {} }
      };
    }
    const btn = document.getElementById('gamepad-btn');
    if (btn) {
      btn.classList.add('shake', 'status-warning');
    }
    showNotification("No game controller connected", 5000);
    gamepadMenu.setGamepadInfo(null);
  }
});

// Initial State Check
setTimeout(() => {
  const gps = navigator.getGamepads ? navigator.getGamepads() : [];
  const hasAnyConnected = Array.from(gps || []).some((g) => g && g.connected);
  const activeGp = gamepadManager.getActiveGamepad();
  const btn = document.getElementById('gamepad-btn');
  if (btn && !activeGp && !hasAnyConnected) {
    btn.classList.add('shake', 'status-warning');
    showNotification("No game controller connected", 5000);
  }
}, 1000);
const visualizer = new Visualizer('visualizer-container');

// Editor State
let editorLastDpad = { up: false, down: false, left: false, right: false };
let lastEngineTextLength = 0;
let selectionAnchor = null;
let currentNotificationTimeout = null;

const bookManager = new BookManager();
bookManager.setTypingEngine(typingEngine);
bookManager.setSettingsManager(settingsManager);
const historyManager = new HistoryManager(bookManager);
const focusManager = new FocusManager();

import { HelpManager } from './ui/HelpManager.js';
const helpManager = new HelpManager(focusManager);
import { BookMenu } from './ui/BookMenu.js';
const bookMenu = new BookMenu();
// Initialize BookMenu Dependencies
bookMenu.setDependencies(bookManager, typingEngine);


const gutter = new Gutter('bottom-bar');
const gutterMode = new GutterMode({ gutter });
const gridOverview = new GridOverview('grid-overview', bookManager, historyManager, spellChecker, settingsManager);
const overviewMode = new OverviewMode({
  gridOverview,
  bookManager,
  historyManager,
  focusManager
});
const spellcheckMenu = new SpellcheckMenu();
const searchMenu = new SearchMenu();
const gameMenu = new GameMenu();
const debugMenu = new DebugMenu({ settingsManager });
const levelSubmitModal = new LevelSubmitModal();
const storyCompleteModal = new StoryCompleteModal();
let storySolver = null;

function syncOverviewInput(fallbackInput = null) {
  let input = fallbackInput;
  try {
    const gp = gamepadManager.getActiveGamepad();
    if (gp && typingEngine.mapper) {
      input = typingEngine.mapper.map(gp);
    }
  } catch (e) { console.warn("Failed to sync overview input", e); }

  if (input && input.buttons) {
    overviewMode.syncInputState(input);
  } else {
    overviewMode.lastButtons = {};
  }
}

function updateCheckIndicator() {
  const checkBtn = document.getElementById('check-mode-btn');
  const connEl = document.getElementById('game-connections-indicator');
  const gameBtn = document.getElementById('game-menu-btn');

  if (gameBtn) {
    gameBtn.classList.toggle('game-active-indicator', Boolean(storySolver?.isActive?.()));
  }

  if (storySolver?.isPlaying?.()) {
    const isCaptainCrawl = Boolean(storySolver?.isPlayingCaptainCrawl?.());
    if (checkBtn) {
      checkBtn.style.display = (focusManager.mode === 'OVERVIEW' || focusManager.mode === 'EDITOR') ? 'flex' : 'none';
      const invalidBlanks = storySolver.countTotalBlankErrors();
      const iconHtml = invalidBlanks > 0
        ? '<i class="fa-solid fa-circle-exclamation check-has-errors"></i>'
        : '<i class="fa-solid fa-circle-check check-no-errors"></i>';
      const badgeHtml = invalidBlanks > 0 ? `<span class="check-error-badge">${invalidBlanks}</span>` : '';
      checkBtn.innerHTML = `${iconHtml}${badgeHtml}`;
    }

    if (connEl) {
      if (!isCaptainCrawl && focusManager.mode === 'OVERVIEW') {
        connEl.style.display = 'flex';
        const status = storySolver.getConnectionsStatus();
        const colorCls = status.colorState === 'green'
          ? 'game-conn-green'
          : (status.colorState === 'yellow' ? 'game-conn-yellow' : 'game-conn-red');
        connEl.classList.toggle('conn-all-green', status.colorState === 'green');
        const badgeHtml = status.correctCount > 0 ? `<span class="game-conn-badge">${status.correctCount}</span>` : '';
        connEl.innerHTML = `<i class="fa-solid fa-square-share-nodes ${colorCls}"></i>${badgeHtml}`;
      } else {
        connEl.style.display = 'none';
      }
    }

    gutter.render();
    return;
  }

  if (connEl) {
    connEl.style.display = 'none';
  }

  if (!checkBtn) return;

  if (!settingsManager.config.spellcheck || storySolver?.isBrowsingOrAuthoring?.()) {
    checkBtn.style.display = 'none';
    gutter.render();
    return;
  }

  checkBtn.style.display = 'flex';
  const { totalErrors } = spellChecker.checkBook(bookManager);
  const iconHtml = totalErrors > 0
    ? '<i class="fa-solid fa-circle-exclamation check-has-errors"></i>'
    : '<i class="fa-solid fa-circle-check check-no-errors"></i>';
  const showBadge = focusManager.mode === 'EDITOR' && totalErrors > 0;
  const badgeHtml = showBadge ? `<span class="check-error-badge">${totalErrors}</span>` : '';

  checkBtn.innerHTML = `${iconHtml}${badgeHtml}`;
  gutter.render();
}

// Hook Menu Close Events
gamepadMenu.onClose = () => {
  if (focusManager.mode === 'GAMEPAD_MENU') focusManager.setMode(focusManager.previousMode || 'EDITOR');
};
settingsManager.onClose = () => {
  if (focusManager.mode === 'SETTINGS_MENU') focusManager.setMode(focusManager.previousMode || 'EDITOR');
};
bookMenu.onClose = () => {
  if (focusManager.mode === 'BOOK_MENU') {
    const mode = focusManager.previousMode || 'EDITOR';
    focusManager.setMode(mode);
    if (mode === 'GUTTER') {
      try {
        const gp = gamepadManager.getActiveGamepad();
        if (gp && typingEngine.mapper) {
          const mapped = typingEngine.mapper.map(gp);
          gutterMode.syncInputState(mapped);
        }
      } catch (e) { console.warn("Failed to sync gutter input", e); }
    }
  }
};
spellcheckMenu.onClose = () => {
  if (focusManager.mode === 'SPELLCHECK_MENU') {
    focusManager.setMode('GUTTER');
    try {
      const gp = gamepadManager.getActiveGamepad();
      if (gp && typingEngine.mapper) {
        const mapped = typingEngine.mapper.map(gp);
        gutterMode.syncInputState(mapped);
      }
    } catch (e) { console.warn("Failed to sync gutter input", e); }
  }
};
searchMenu.onClose = () => {
  if (focusManager.mode === 'SEARCH_MENU') {
    focusManager.setMode('GUTTER');
    try {
      const gp = gamepadManager.getActiveGamepad();
      if (gp && typingEngine.mapper) {
        const mapped = typingEngine.mapper.map(gp);
        gutterMode.syncInputState(mapped);
      }
    } catch (e) { console.warn("Failed to sync gutter input", e); }
  }
};
gameMenu.onClose = () => {
  if (focusManager.mode === 'GAME_MENU') {
    focusManager.setMode('GUTTER');
    try {
      const gp = gamepadManager.getActiveGamepad();
      if (gp && typingEngine.mapper) {
        const mapped = typingEngine.mapper.map(gp);
        gutterMode.syncInputState(mapped);
      }
    } catch (e) { console.warn("Failed to sync gutter input", e); }
  }
};
debugMenu.onClose = () => {
  if (focusManager.mode === 'DEBUG_MENU') {
    const mode = focusManager.previousMode || 'EDITOR';
    focusManager.setMode(mode);
    if (mode === 'GUTTER') {
      try {
        const gp = gamepadManager.getActiveGamepad();
        if (gp && typingEngine.mapper) {
          const mapped = typingEngine.mapper.map(gp);
          gutterMode.syncInputState(mapped);
        }
      } catch (e) { console.warn("Failed to sync gutter input", e); }
    }
  }
};
levelSubmitModal.onClose = (lastInput = null) => {
  if (focusManager.mode === 'GAME_MODAL') {
    syncOverviewInput(lastInput);
    focusManager.setMode('OVERVIEW');
  }
};
storyCompleteModal.onClose = (lastInput = null) => {
  if (focusManager.mode === 'GAME_MODAL') {
    syncOverviewInput(lastInput);
    focusManager.setMode('OVERVIEW');
  }
};

const editorMode = new EditorMode({
  typingEngine,
  bookManager,
  historyManager,
  focusManager,
  gridOverview,
  overviewMode,
  visualizer,
  gamepadManager,
  renderer: editorRenderer,
  settingsManager,
  spellChecker,
  showNotification: (msg) => showNotification(msg),
  onContentChange: () => updateCheckIndicator(),
  onVisualSelect: (cursor) => {
    visualSelectMode.enter(cursor);
    focusManager.setMode('VISUAL_SELECT');
  }
});

const visualSelectMode = new VisualSelectMode({
  bookManager,
  renderer: editorRenderer,
  historyManager,
  focusManager,
  typingEngine,
  gamepadManager,
  showNotification: (msg) => showNotification(msg)
});

const renamingMode = new RenamingMode({
  typingEngine,
  bookManager,
  historyManager,
  focusManager,
  gridOverview,
  overviewMode,
  editorRenderer,
  visualizer
});

const wordListEditMode = new WordListEditMode({
  typingEngine,
  bookManager,
  focusManager,
  editorRenderer,
  visualizer,
  gamepadManager,
  spellChecker,
  showNotification: (msg) => showNotification(msg),
  onExitToMenu: (frameInput) => {
    updateCheckIndicator();
    focusManager.setMode('SPELLCHECK_MENU');
    spellcheckMenu.open(frameInput);
  }
});

const checkingMode = new CheckingMode({
  typingEngine,
  bookManager,
  historyManager,
  focusManager,
  gridOverview,
  overviewMode,
  visualizer,
  gamepadManager,
  renderer: editorRenderer,
  spellChecker,
  showNotification: (msg) => showNotification(msg),
  onIndicatorsUpdate: () => updateCheckIndicator(),
  onReturnToSpellMenu: (frameInput) => {
    updateCheckIndicator();
    focusManager.setMode('SPELLCHECK_MENU');
    spellcheckMenu.open(frameInput);
  }
});

spellcheckMenu.onAction = (action) => {
  const gp = gamepadManager.getActiveGamepad();
  const currentInput = (gp && typingEngine.mapper) ? typingEngine.mapper.map(gp) : null;

  if (action === 'ignore_words') {
    wordListEditMode.start('ignore_words', currentInput);
  } else if (action === 'add_words') {
    wordListEditMode.start('add_words', currentInput);
  } else if (action === 'check_book') {
    checkingMode.enter('book', currentInput);
  } else if (action === 'check_part') {
    checkingMode.enter('part', currentInput);
  }
};

const findingMode = new FindingMode({
  typingEngine,
  bookManager,
  focusManager,
  gridOverview,
  overviewMode,
  gamepadManager,
  renderer: editorRenderer,
  visualSelectMode,
  showNotification: (msg) => showNotification(msg),
  onIndicatorsUpdate: () => updateCheckIndicator(),
  onReturnToSearchMenu: (frameInput) => {
    focusManager.setMode('SEARCH_MENU');
    searchMenu.open(frameInput);
  }
});

searchMenu.onAction = (action) => {
  const gp = gamepadManager.getActiveGamepad();
  const currentInput = (gp && typingEngine.mapper) ? typingEngine.mapper.map(gp) : null;

  if (action === 'search_part') {
    findingMode.enter('part', currentInput);
  } else if (action === 'search_book') {
    findingMode.enter('book', currentInput);
  }
};

storySolver = new StorySolverGame({
  typingEngine,
  bookManager,
  focusManager,
  gridOverview,
  overviewMode,
  gamepadManager,
  renderer: editorRenderer,
  settingsManager,
  spellChecker,
  visualizer,
  gameMenu,
  levelSubmitModal,
  storyCompleteModal,
  showNotification: (msg) => showNotification(msg),
  updateStatusText: (m) => updateStatusText(m),
  onIndicatorsUpdate: () => {
    updateCheckIndicator();
    updateStatusText(focusManager.mode);
  },
});
overviewMode.storySolver = storySolver;
gridOverview.setGameDependencies(storySolver);
bookManager.onMutation = () => storySolver.saveBrowserMutations();

gameMenu.onConfigChange = (cfg) => {
  storySolver.setSettings(cfg);
};
gameMenu.onAction = (action, cfg) => {
  if (action === 'story_solver') {
    storySolver.enterLevelBrowser(cfg, 'story_solver');
  } else if (action === 'captain_crawl') {
    storySolver.enterLevelBrowser(cfg, 'captain_crawl');
  } else if (action === 'exit_level') {
    storySolver.enterLevelBrowser(cfg);
  } else if (action === 'exit_game') {
    storySolver.exitGame();
  }
};
levelSubmitModal.onAction = (action, levelData, urls) => {
  storySolver.handleLevelSubmitAction(action, levelData, urls);
};
storyCompleteModal.onAction = (action) => {
  if (action === 'play_again') {
    storySolver.startLevel(storySolver.playState?.levelKey);
  } else if (action === 'level_browser') {
    storySolver.enterLevelBrowser();
  } else if (action === 'exit_game') {
    storySolver.exitGame();
  }
};

const inputRouter = new InputRouter({
  focusManager,
  gutterMode,
  overviewMode,
  editorMode,
  visualSelectMode,
  renamingMode,
  checkingMode,
  findingMode,
  wordListEditMode,
  settingsManager,
  gamepadMenu,
  bookMenu,
  spellcheckMenu,
  searchMenu,
  gameMenu,
  debugMenu,
  storySolver,
  helpManager,
  gridOverview,
  gamepadManager,
  typingEngine,
  bookManager,
  editorRenderer,
  historyManager
});

// Initialize Calibration Manager
const calibrationManager = new CalibrationManager(
  gamepadManager,
  typingEngine.mapper,
  () => {
    // Calibration close callback
    focusManager.setMode('EDITOR');
  }
);

// Focus Changes
focusManager.onChange = (mode) => {
  console.log("Mode changed to:", mode);

  if (mode !== 'CHECKING') {
    checkingMode.hideUI();
  }
  if (mode !== 'FINDING') {
    findingMode.hideUI();
  }
  if (mode !== 'EDITOR') {
    editorMode.clearAutocomplete?.();
  }

  const editorViewEl = document.getElementById('editor-view');
  if (editorViewEl) {
    editorViewEl.classList.toggle('checking-active', mode === 'CHECKING' || mode === 'FINDING');
    const visPlacement = settingsManager.config.visualizerPlacement || 'BOTTOM_CENTER';
    if (!settingsManager.config.visualizer || !visPlacement.startsWith('TOP')) {
      editorViewEl.style.paddingTop = (mode === 'CHECKING' || mode === 'FINDING') ? '76px' : '2rem';
    }
  }

  // Toggle UI visibility based on mode
  if (mode === 'OVERVIEW') {
    storySolver?.handleAuthoringModeReturnToOverview?.();
    if (storySolver?.isBrowsingOrAuthoring?.()) {
      storySolver.saveBrowserMutations();
    }
    overviewMode.activate();
    document.querySelector('.editor-container').style.display = 'none';
    document.getElementById('visualizer-container').style.display = 'none';
  } else if (mode === 'EDITOR' || mode === 'RENAMING' || mode === 'CHECKING' || mode === 'FINDING' || mode === 'WORD_LIST_EDIT') {
    overviewMode.deactivate();
    document.querySelector('.editor-container').style.display = 'flex';
    document.getElementById('visualizer-container').style.display = 'flex';

    // Ensure editor reflects current part content (Only for EDITOR, Renaming/Checking/WordList handle their own state)
    if (mode === 'EDITOR') {
      if (storySolver?.isPlaying?.()) {
        storySolver.resetEditorState();
        storySolver.renderActivePart();
      } else {
        editorMode.resetState();
        const part = bookManager.getCurrentPart();
        if (part) editorRenderer.render(part);
      }
    }
  }

  if (mode !== 'EDITOR' && storySolver?.isPlayingCaptainCrawl?.()) {
    storySolver.captainCrawl?.resetTickClock?.();
  }

  if (mode === 'GUTTER') {
    gutterMode.activate();
  } else {
    gutterMode.deactivate();
  }
  updateStatusText(mode);
  updateCheckIndicator();
};

// Persistent Status Helper
function updateStatusText(mode) {
  const area = document.getElementById('notification-area');
  if (!area) return;

  // Icon Updates (Always update)
  const modeIcon = document.getElementById('mode-indicator');
  const caseIcon = document.getElementById('case-indicator');

  if (mode === 'VISUAL_SELECT') {
    if (modeIcon) modeIcon.innerHTML = '<i class="fa-solid fa-eye"></i>';
    if (caseIcon) caseIcon.style.display = 'none';
  } else if (mode === 'OVERVIEW') {
    if (modeIcon) modeIcon.innerHTML = '<i class="fa-solid fa-arrows-up-down-left-right"></i>';
    if (caseIcon) caseIcon.style.display = 'flex';
  } else if (mode === 'CHECKING') {
    if (modeIcon) modeIcon.innerHTML = '<i class="fa-solid fa-spell-check"></i>';
    if (caseIcon) caseIcon.style.display = 'flex';
  } else if (mode === 'FINDING') {
    if (modeIcon) modeIcon.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i>';
    if (caseIcon) caseIcon.style.display = 'flex';
  } else if (mode === 'EDITOR' || mode === 'RENAMING' || mode === 'WORD_LIST_EDIT') {
    if (modeIcon) {
      let isModifier = false;
      try {
        const gp = gamepadManager.getActiveGamepad();
        if (gp && typingEngine && typingEngine.mapper) {
          const mapped = typingEngine.mapper.map(gp);
          if (mapped && mapped.buttons && mapped.buttons.north) {
            isModifier = true;
          }
        }
      } catch (e) { console.warn("Status Icon Modifier Check Failed", e); }

      modeIcon.innerHTML = isModifier ? '<i class="fa-solid fa-pause"></i>' : '<i class="fa-solid fa-border-none"></i>';
    }
    if (caseIcon) caseIcon.style.display = 'flex';
  } else {
    if (caseIcon) caseIcon.style.display = 'flex'; // Default show
  }

  // Text Updates (Blocked by Notification)
  if (currentNotificationTimeout) return;

  let html = '';
  if (mode === 'OVERVIEW') {
    const isUpdate = !!focusManager.citationUpdateTarget || !!storySolver?.pendingCitationSlot;
    const updateText = isUpdate
      ? `Update (<strong>Prev:</strong> ${overviewMode.cursor.x}, ${overviewMode.cursor.y})`
      : `Cite`;

    if (storySolver?.isPlaying?.()) {
      html = `
              <span class="notification-persistent">
                  <i class="fa-solid fa-arrows-up-down-left-right icon-purple"></i> Pan&emsp;
                  <i class="fa-solid fa-a icon-green"></i> Open&emsp;
                  <i class="fa-solid fa-b icon-red"></i> ${updateText}
              </span>
          `;
    } else if (storySolver?.isBrowsingOrAuthoring?.()) {
      html = `
              <span class="notification-persistent">
                  <i class="fa-solid fa-arrows-up-down-left-right icon-purple"></i> Pan&emsp;
                  <i class="fa-solid fa-a icon-green"></i> Play / New&emsp;
                  <i class="fa-solid fa-x icon-blue"></i> <strong>Hold:</strong> Edit&emsp;
                  <i class="fa-solid fa-y icon-yellow"></i> Rename&emsp;
                  <i class="fa-solid fa-b icon-red"></i> Submit
              </span>
          `;
    } else {
      html = `
              <span class="notification-persistent">
                  <i class="fa-solid fa-arrows-up-down-left-right icon-purple"></i> Pan&emsp;
                  <i class="fa-solid fa-x icon-blue"></i> <strong>Hold 3s:</strong> Delete&emsp;
                  <i class="fa-solid fa-y icon-yellow"></i> Rename&emsp;
                  <i class="fa-solid fa-b icon-red"></i> ${updateText}
              </span>
          `;
    }
  } else if (mode === 'RENAMING') {
    const oldName = focusManager.renameTarget ? focusManager.renameTarget.oldName : 'Unknown';
    html = `
            <span class="notification-persistent">
                <i class="fa-solid fa-b icon-red"></i> Rename Part (Prior Name: ${oldName})&emsp;
                <i class="fa-solid fa-square-caret-left icon-grey"></i> <strong>Select:</strong> Cancel Rename
            </span>
        `;
  } else if (mode === 'EDITOR') {
    if (storySolver?.isPlayingCaptainCrawl?.()) {
      const flash = storySolver.captainCrawl?.getGutterFlashInfo?.();
      if (flash && flash.message) {
        html = `<span class="notification-persistent cc-gutter-${flash.kind}-flash">${flash.message}</span>`;
      } else {
        html = `<span class="notification-persistent">${storySolver.captainCrawl?.getStatusSummaryText?.() || ''}</span>`;
      }
    } else {
      const part = bookManager.getCurrentPart();
      if (part) {
        html = `
            <span class="notification-persistent" style="font-family: var(--app-font);">
               <strong style="color:var(--color-accent)">${bookManager.bookName}</strong> &mdash; ${part.name} <span style="color: #888;">(${part.x} . ${part.y})</span>
            </span>
          `;
      }
    }
  } else if (mode === 'CALIBRATION') {
    html = `
        <span class="notification-persistent">
             <i class="fa-solid fa-asterisk" style="color: violet;"></i> 
             <strong>Hold any button 5 seconds:</strong> Cancel calibration
        </span>
      `;
  } else if (mode === 'WORD_LIST_EDIT') {
    const listTitle = wordListEditMode.targetType === 'add_words' ? 'Add Words' : 'Ignore Words';
    html = `
        <span class="notification-persistent">
            <strong>${listTitle}</strong>&emsp;
            <i class="fa-solid fa-a icon-green"></i> Save&emsp;
            <i class="fa-solid fa-square-caret-left icon-grey"></i> <strong>Select:</strong> Cancel
        </span>
    `;
  } else if (mode === 'CHECKING') {
    html = `
        <span class="notification-persistent">
            <i class="fa-solid fa-arrows-left-right icon-purple"></i> Error&emsp;
            <i class="fa-solid fa-arrows-up-down icon-purple"></i> Fix&emsp;
            <strong>RB</strong> Apply&emsp;
            <i class="fa-solid fa-y icon-yellow"></i> Ignore&emsp;
            <i class="fa-solid fa-x icon-blue"></i> Del&emsp;
            <i class="fa-solid fa-a icon-green"></i> Space&emsp;
            <i class="fa-solid fa-b icon-red"></i> Newline&emsp;
            <strong>LB</strong> Backspace
        </span>
    `;
  } else if (mode === 'FINDING') {
    html = `
        <span class="notification-persistent">
            <i class="fa-solid fa-b icon-red"></i> / <strong>RB</strong> Next&emsp;
            <i class="fa-solid fa-x icon-blue"></i> / <strong>LB</strong> Prev&emsp;
            <i class="fa-solid fa-y icon-yellow"></i> Clear&emsp;
            <i class="fa-solid fa-a icon-green"></i> Editor&emsp;
            <i class="fa-solid fa-square-caret-right icon-grey"></i> <strong>Start:</strong> Menu
        </span>
    `;
  } else if (mode === 'VISUAL_SELECT') {
    html = `
        <span class="notification-persistent">
             <i class="fa-solid fa-x icon-blue"></i> Cut&emsp;
             <i class="fa-solid fa-a icon-green"></i> Copy&emsp;
             <i class="fa-solid fa-b icon-red"></i> Cancel
        </span>
      `;
  }

  area.innerHTML = html;
}

// Notification Helper
function showNotification(msg) {
  const area = document.getElementById('notification-area');
  if (!area) return;

  if (currentNotificationTimeout) {
    clearTimeout(currentNotificationTimeout);
    currentNotificationTimeout = null;
  }

  area.innerHTML = ''; // Clear persistent text

  const el = document.createElement('div');
  el.className = 'notification-toast';
  el.innerText = msg;
  area.appendChild(el);

  // Auto remove and restore status
  currentNotificationTimeout = setTimeout(() => {
    if (el.parentNode) el.parentNode.removeChild(el);
    currentNotificationTimeout = null;
    updateStatusText(focusManager.mode);
  }, 3000);
}

// Confirmation Helper
let confirmCallback = null;
function showConfirmModal(message, onConfirm) {
  const modal = document.getElementById('confirm-modal');
  const msgEl = document.getElementById('confirm-message');
  if (modal && msgEl) {
    msgEl.innerText = message;
    modal.style.display = 'flex';
    confirmCallback = onConfirm;
    focusManager.setMode('DIALOG_CONFIRM'); // New mode to trap input
  }
}

// Settings Integration
settingsManager.onAction = (action) => {
  if (action === 'calibrate') {
    settingsManager.toggle();
    calibrationManager.start();
  }
};

// Button Handlers
document.getElementById('help-btn')?.addEventListener('click', () => {
  helpManager.toggle();
});

window.addEventListener('request-help-toggle', (e) => {
  helpManager.toggle(e.detail.input);
});



function applyBookMetadata(meta) {
  if (!meta) return;
  if (meta.writingSystem) {
    typingEngine.setMapping(meta.writingSystem);
  }
  if (meta.font) {
    document.documentElement.style.setProperty('--app-font', meta.font);
  }
  document.documentElement.style.setProperty('--app-font-size', meta.fontSize || '24px');
}

// Book Menu Actions
bookMenu.onAction = (action) => {
  if (action === 'rename_book') {
    focusManager.renameTarget = { type: 'BOOK', oldName: bookManager.bookName };
    typingEngine.reset(bookManager.bookName);
    focusManager.setMode('RENAMING');
  } else if (action === 'update_metadata') {
    applyBookMetadata(bookManager.metadata);
    // Re-render
    const part = bookManager.getCurrentPart();
    if (part) {
      if (storySolver?.isPlaying?.()) storySolver.renderActivePart();
      else editorRenderer.render(part);
    }
    updateCheckIndicator();
  } else if (action === 'new') {
    inputRouter.requestConfirm('Create new book? Unsaved changes will be lost.', () => {
      // Get Defaults from Mapping & Settings
      const mapping = typingEngine.mappings;
      const bookName = mapping?.STARTING_BOOK_NAME || "Untitled Book";
      const partName = mapping?.STARTING_MAIN_NAME || "Main";
      const writingSystem = typingEngine.currentMappingName;
      const defaultFont = settingsManager.config.defaultFont || "Courier New";
      const defaultFontSize = settingsManager.config.defaultFontSize || "24px";

      if (bookManager.startNewBook) {
        bookManager.startNewBook(partName, writingSystem, defaultFont, defaultFontSize);
        bookManager.setBookName(bookName); // Updates filename too
      } else {
        // Fallback if startNewBook missing (it shouldn't be)
        bookManager.loadBook({}, "untitled.htz");
        bookManager.createPart(0, 0);
        bookManager.setBookName(bookName);
        bookManager.metadata.font = defaultFont;
        bookManager.metadata.fontSize = defaultFontSize;
        const p = bookManager.getPart(0, 0);
        if (p) p.name = partName;
      }

      applyBookMetadata(bookManager.metadata);

      // Update Editor State
      const part = bookManager.getCurrentPart();
      if (part) {
        typingEngine.reset(part.content);
        if (typeof lastEngineTextLength !== 'undefined') lastEngineTextLength = part.content.length;
        editorRenderer.render(part);
      }

      focusManager.setMode('EDITOR');
      gridOverview.render();
      updateCheckIndicator();
      showNotification('New Book Created');
    });
  } else if (action === 'save') {
    const content = bookManager.exportBook();
    const filename = bookManager.filename || "my_book.htz";

    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showNotification('Book Saved to Downloads');
  } else if (action === 'open') {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.htz,.json';
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = JSON.parse(e.target.result);
          bookManager.loadBook(data, file.name || "imported.htz");
          applyBookMetadata(bookManager.metadata);

          // Update Editor State
          const part = bookManager.getCurrentPart();
          if (part) {
            typingEngine.reset(part.content);
            if (typeof lastEngineTextLength !== 'undefined') lastEngineTextLength = part.content.length;
            editorRenderer.render(part);
          }

          focusManager.setMode('EDITOR');
          gridOverview.render();
          updateCheckIndicator();
          showNotification(`Loaded ${file.name}`);
        } catch (err) {
          console.error(err);
          showNotification("Failed to load book");
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }
};

const gearBtn = document.getElementById('settings-btn');
if (gearBtn) {
  gearBtn.addEventListener('click', () => {
    if (!settingsManager.isOpen) {
      settingsManager.toggle();
      focusManager.setMode('SETTINGS_MENU');
    }
  });

  const gamepadBtn = document.getElementById('gamepad-btn');
  gamepadBtn.addEventListener('click', () => {
    if (!gamepadMenu.isOpen) {
      gamepadMenu.toggle();
      focusManager.setMode('GAMEPAD_MENU');
    }
  });

  const bookBtn = document.getElementById('book-menu-btn');
  if (bookBtn) {
    bookBtn.addEventListener('click', () => {
      if (!bookMenu.isOpen) {
        bookMenu.toggle();
        focusManager.setMode('BOOK_MENU');
      }
    });
  }

  const exportBtn = document.getElementById('export-logs-btn');
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      if (debugMenu.isOpen) {
        debugMenu.close();
      } else {
        const gp = gamepadManager.getActiveGamepad();
        const currentInput = (gp && typingEngine.mapper) ? typingEngine.mapper.map(gp) : null;
        debugMenu.open(currentInput);
        focusManager.setMode('DEBUG_MENU');
      }
    });
  }

  const searchBtn = document.getElementById('search-mode-btn');
  if (searchBtn) {
    searchBtn.addEventListener('click', () => {
      if (!searchMenu.isOpen) {
        const gp = gamepadManager.getActiveGamepad();
        const currentInput = (gp && typingEngine.mapper) ? typingEngine.mapper.map(gp) : null;
        searchMenu.open(currentInput);
        focusManager.setMode('SEARCH_MENU');
      }
    });
  }

  const checkBtn = document.getElementById('check-mode-btn');
  if (checkBtn) {
    checkBtn.addEventListener('click', () => {
      if (storySolver?.isPlaying?.()) {
        const remaining = storySolver.countTotalBlankErrors();
        showNotification(remaining > 0 ? `${remaining} blank(s) remaining` : 'All blanks correct!');
        return;
      }
      if (!spellcheckMenu.isOpen) {
        const gp = gamepadManager.getActiveGamepad();
        const currentInput = (gp && typingEngine.mapper) ? typingEngine.mapper.map(gp) : null;
        spellcheckMenu.open(currentInput);
        focusManager.setMode('SPELLCHECK_MENU');
      }
    });
  }

  const gameBtn = document.getElementById('game-menu-btn');
  if (gameBtn) {
    gameBtn.addEventListener('click', () => {
      if (!gameMenu.isOpen) {
        const gp = gamepadManager.getActiveGamepad();
        const currentInput = (gp && typingEngine.mapper) ? typingEngine.mapper.map(gp) : null;
        gameMenu.open(currentInput);
        focusManager.setMode('GAME_MENU');
      }
    });
  }
}

settingsManager.onUpdate = (config) => {
  console.log('[Settings] Update received:', config);

  // Apply Settings
  const vContainer = document.getElementById('visualizer-container');
  const dStatus = document.getElementById('debug-status');
  const editor = document.getElementById('editor-view');
  const exportBtn = document.getElementById('export-logs-btn');

  console.log('[Settings] Elements found:', {
    vContainer: !!vContainer,
    dStatus: !!dStatus,
    exportBtn: !!exportBtn
  });

  if (vContainer) {
    const showVis = config.visualizer ? '1' : '0';
    console.log('[Settings] Setting visualizer opacity to:', showVis);
    vContainer.style.opacity = showVis;
    // Also set visibility to ensure it doesn't block clicks if 0 opacity
    vContainer.style.visibility = config.visualizer ? 'visible' : 'hidden';

    // Apply Placement Class
    vContainer.className = 'visualizer'; // Reset
    const placement = config.visualizerPlacement || 'BOTTOM_CENTER';
    console.log('[Settings] Visualizer placement:', placement);

    if (placement === 'BOTTOM_CENTER') vContainer.classList.add('vis-bottom-center');
    else if (placement === 'BOTTOM_OUTER') vContainer.classList.add('vis-bottom-outer');
    else if (placement === 'TOP_CENTER') vContainer.classList.add('vis-top-center');
    else if (placement === 'TOP_OUTER') vContainer.classList.add('vis-top-outer');

    // Smart Scroll Padding
    if (editor) {
      editor.style.paddingTop = '2rem';
      editor.style.paddingBottom = '2rem';

      if (placement.startsWith('TOP')) {
        editor.style.paddingTop = '320px';
      } else {
        editor.style.paddingTop = (focusManager.mode === 'CHECKING' || focusManager.mode === 'FINDING') ? '76px' : '2rem';
        editor.style.paddingBottom = '320px';
      }
    }
  }

  if (exportBtn) {
    exportBtn.style.display = '';
  }

  if (debugMenu?.isOpen) {
    debugMenu.render();
  }

  if (dStatus) {
    dStatus.style.display = config.debug ? 'block' : 'none';

    // Dynamic Placement
    dStatus.className = ''; // Reset
    // Default to bottom right if Vis is OFF or Vis is TOP
    let placement = 'debug-bottom-right';

    if (config.visualizer) {
      if (config.visualizerPlacement && config.visualizerPlacement.startsWith('BOTTOM')) {
        placement = 'debug-top-right';
      }
    }

    dStatus.classList.add(placement);
  }

  // Sync InputDebugOverlay visibility
  if (typeof debugOverlay !== 'undefined') {
    debugOverlay.visible = config.debug;
    if (debugOverlay.element) {
      debugOverlay.element.style.display = config.debug ? 'block' : 'none';
    }
  }

  typingEngine.mapper.DEADZONE = config.deadzone;

  if (storySolver?.isActive?.()) {
    storySolver.applyDefaultFontSettings?.();
  }

  // Refresh Editor to reflect cursor changes immediately
  if (config.autocomplete === false) {
    editorMode.clearAutocomplete?.();
  }

  if (focusManager.mode === 'EDITOR' || focusManager.mode === 'GUTTER' || settingsManager.isOpen) {
    const part = bookManager.getCurrentPart();
    if (part) {
      if (storySolver?.isPlaying?.()) storySolver.renderActivePart();
      else editorRenderer.render(part);
    }
  }
  updateCheckIndicator();
  if (focusManager.mode === 'OVERVIEW') {
    gridOverview.render();
  }
};

// Initial Render
settingsManager.loadSettings(); // Force load from persistence
settingsManager.render();
settingsManager.onUpdate(settingsManager.config);

// Link GamepadMenu Deadzone to Settings
if (gamepadMenu && settingsManager) {
  // Initialize GamepadMenu with current setting
  gamepadMenu.setDeadzone(settingsManager.config.deadzone || 0.5);

  // Handle updates from GamepadMenu
  gamepadMenu.onDeadzoneChange = (val) => {
    console.log('[Main] Deadzone updated via GamepadMenu:', val);
    settingsManager.config.deadzone = val;
    settingsManager.saveSettings();
    typingEngine.mapper.DEADZONE = val;
  };
}
updateStatusText(focusManager.mode); // Ensure initial status text is shown
updateCheckIndicator();

window.addEventListener('request-editor-focus', () => {
  focusManager.setMode('EDITOR');
});

window.addEventListener('request-rename', (e) => {
  console.log("Request Rename Data:", e.detail);
  const { x, y, name } = e.detail;
  // Previously opened modal. Now we switch to RENAMING mode inline.
  // We need to know WHICH part we are renaming to block movement?
  // GridOverview handles the "selected" logic. We just need to capture input.

  // Actually, GridOverview dispatches this.
  // We should switch TypingEngine to the name content.
  const initialName = name ? name.trim() : '';
  console.log("Renaming Initial Name:", initialName);

  typingEngine.reset(initialName);
  console.log("Buffer after reset:", typingEngine.getBufferText());

  // Set cursor to end
  typingEngine.state.cursor = initialName.length;

  // Store target coordinates in focusManager or a temp var? 
  // Let's attach it to focusManager for convenience
  focusManager.renameTarget = { x, y, oldName: name };

  focusManager.renameState = {
    content: initialName,
    cursor: initialName.length,
    lastLength: initialName.length,
    lastDpad: { up: false, down: false, left: false, right: false }
  };

  focusManager.setMode('RENAMING');

  editorRenderer.render({
    content: initialName,
    cursor: initialName.length
  });
});

window.addEventListener('request-help-toggle', (e) => {
  const input = e.detail?.input;
  helpManager.toggle(input);
});

// Replaced static listener with global event listener
// Fallback clipboard method
const fallbackCopy = (text) => {
  try {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";  // Avoid scrolling to bottom
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const successful = document.execCommand('copy');
    document.body.removeChild(textArea);
    if (successful) {
      showNotification('Debug logs copied (fallback)!', 3000);
    } else {
      console.error("Fallback copy failed.");
      window.prompt("Copy logs manually:", text);
    }
  } catch (err) {
    console.error('Fallback: Oops, unable to copy', err);
    window.prompt("Copy logs manually:", text);
  }
};

function buildCombinedDebugLogs() {
  const consoleLogs = logger.export();
  const historyLogs = historyManager.exportLogs();
  return `=== CONSOLE LOGS ===\n${consoleLogs}\n\n=== HISTORY LOGS ===\n${historyLogs}`;
}

function exportDebugLogs() {
  const combined = buildCombinedDebugLogs();

  // 1. Always log to console as backup
  console.log("--- DEBUG LOG EXPORT ---");
  console.log(combined);
  console.log("------------------------");

  // 2. Try Clipboard API
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(combined).then(() => {
      showNotification('Debug logs copied to clipboard!', 3000);
    }).catch(err => {
      console.error('Clipboard API failed', err);
      fallbackCopy(combined);
    });
  } else {
    fallbackCopy(combined);
  }

  // 3. Download File (Original behavior)
  logger.download();
}

debugMenu.onAction = (action) => {
  if (action === 'copy_logs') {
    exportDebugLogs();
  } else if (action === 'submit_issue') {
    const activeGp = gamepadManager.getActiveGamepad();
    const connected = Object.values(gamepadManager.controllers).map((gp) => ({
      index: gp.index,
      id: gp.id,
      mapping: gp.mapping || 'none',
      connected: gp.connected,
    }));
    const issueUrl = debugMenu.buildIssueUrl({
      loggerInstance: logger,
      context: {
        activeGamepad: activeGp
          ? {
              index: activeGp.index,
              id: activeGp.id,
              mapping: activeGp.mapping || 'none',
            }
          : null,
        connectedGamepads: connected,
        lockedIndex: gamepadManager.lockedIndex,
        developerMode: Boolean(settingsManager.config.debug),
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      },
    });

    const combined = buildCombinedDebugLogs();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(combined).catch(() => {});
    }
    if (typeof window !== 'undefined' && window.open) {
      window.open(issueUrl, '_blank', 'noopener,noreferrer');
    }
    showNotification('Opening GitHub issue ticket with recent devlogs');
  }
};

window.addEventListener('request-export-logs', exportDebugLogs);

window.addEventListener('request-citation-insert', (e) => {
  console.log("Main: Received request-citation-insert", e.detail);
  const { x, y } = e.detail;

  if (storySolver?.isPlaying?.()) {
    storySolver.handleCitationInsert(x, y);
    return;
  }

  const part = bookManager.getCurrentPart();

  if (part) {
    const tag = `{{cite:${x},${y}}}`;
    let content = part.content || "";
    let newCursor = part.cursor || 0;

    // CHECK: Are we updating an existing citation?
    if (focusManager.citationUpdateTarget) {
      const { start, end } = focusManager.citationUpdateTarget;
      // Replace the range
      content = content.slice(0, start) + tag + content.slice(end);
      // Cursor after the tag
      newCursor = start + tag.length;

      showNotification(`Link updated to (${x},${y})`);
      focusManager.citationUpdateTarget = null;
      gridOverview.setLinkTarget(null);
    } else {
      // New Insertion at cursor
      const cursor = part.cursor || 0;
      content = content.slice(0, cursor) + tag + content.slice(cursor);
      newCursor = cursor + tag.length;
      showNotification(`Link to (${x},${y}) inserted`);
    }

    bookManager.setCurrentPartContent(content);
    bookManager.setPartCursor(newCursor);

    // CRITICAL: Sync TypingEngine so it knows about the inserted tag!
    typingEngine.reset(content);

    // Check if we have the gamepad instance from the event frame? 
    // We don't have it directly here.
    // But we can force the NEXT frame to treat inputs as 'held' not 'pressed'.
    // We can't easily get the 'gamepad' object here though.
    // Solution: main.js loop handles the update.
    // If we rely on main loop, we need to ensure main loop knows we just switched.
    // Or we manually update gamepadManager.lastButtons?

    // Better: If we have a reference to the gamepad manager or current state.
    // Workaround: TypingEngine.resetInputState needs a gamepad object.
    // We can access gamepadManager.detect() if implementation allows, or wait for next frame loop.

    // Actually, simply clearing 'lastButtons' in Main Loop isn't enough for TypingEngine's internal 'lastInput'.
    // We need to tell TypingEngine to ignore the *first* frame of input after reset.
    // Or we update lastEngineTextLength.

    // Let's modify TypingEngine.js to allow partial update or just accept that we need to suppress 1 frame?
    // main.js lines ~600: gamepadManager.on('frame').
    // If we just set a flag 'justSwitchedMode = true' and pass it?

    // Simpler: gamepadManager provides 'getGamepads()'.
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = gamepadManager.getActiveGamepad() || gps[0];
    if (gp) {
      typingEngine.resetInputState(gp);
    }

    if (part) {
      historyManager.push({
        type: 'ADD_CITATION',
        partKey: bookManager.currentPartKey,
        data: {
          text: tag,
          index: focusManager.citationUpdateTarget ? focusManager.citationUpdateTarget.start : (part.cursor || 0)
        }
      });
    }

    lastEngineTextLength = content.length;

    focusManager.setMode('EDITOR');
  } else {
    showNotification("No active part to link from.");
  }
});

// --- Main Loop ---
// --- Initialization ---
// Load Persistence last to ensure UI helpers (showNotification) are ready
(async function init() {
  if (await bookManager.loadFromStorage()) {
    setTimeout(() => {
      if (typeof showNotification === 'function') {
        showNotification("Restored Book from Storage");
      }
      // Refresh Editor State with Loaded Data
      const part = bookManager.getCurrentPart();
      if (part) {
        typingEngine.reset(part.content);
        lastEngineTextLength = part.content.length; // Ensure global sync
        if (typeof editorRenderer !== 'undefined') editorRenderer.render(part, null);
      }
      focusManager.setMode('EDITOR');

      // Fix Duplication: Ensure EditorMode knows about the loaded content
      if (typeof editorMode !== 'undefined') editorMode.resetState();

      // Apply Metadata from Loaded Book
      applyBookMetadata(bookManager.metadata);

      updateStatusText(focusManager.mode);
      updateCheckIndicator();
    }, 100);
  } else {
    // New Session
    bookManager.metadata.font = settingsManager.config.defaultFont || bookManager.metadata.font;
    bookManager.metadata.fontSize = settingsManager.config.defaultFontSize || bookManager.metadata.fontSize;
    applyBookMetadata(bookManager.metadata);
    focusManager.setMode('EDITOR');
  }

  // Start Game Loop if not already running (it is running below via Raf)
})();


// --- Game Loop ---
function loop() {
  requestAnimationFrame(loop);

  if (!document.hasFocus()) {
    storySolver?.captainCrawl?.resetTickClock?.();
    return;
  }

  const gamepad = gamepadManager.getActiveGamepad();

  if (storySolver?.isPlayingCaptainCrawl?.() && focusManager.mode === 'EDITOR') {
    storySolver.stepSimulation(performance.now(), gamepad || null);
  } else {
    storySolver?.captainCrawl?.resetTickClock?.();
  }

  if (!gamepad) {
    if (focusManager.mode !== 'DIALOG_CONFIRM' && focusManager.mode !== 'OVERVIEW') {
      // visualizer.renderWaiting(); // optional
    }
    return;
  }

  // Poll Input
  const frameInput = typingEngine.mapper.map(gamepad);

  // Debug Overlay Update
  debugOverlay.render(gamepad);

  // Show Input in Visualizer (if visible)
  // visualizer.updateInput(frameInput); 

  // Global Undo/Redo (Meta) ?? 
  // currently inside EDITOR/VISUAL_SELECT. 

  // --- 1. Priority Overlays ---
  if (calibrationManager && calibrationManager.isCalibrating) {
    calibrationManager.handleInput(gamepad);
    return;
  }


  // --- Input Routing ---
  inputRouter.route(frameInput, gamepad);

  // Update Case Indicator
  const puncLayers = typingEngine.getPunctuationLayers();
  focusManager.updateCaseIcon(
    typingEngine.state.caseMode,
    typingEngine.getCaseModeType(),
    typingEngine.state.mode === 'PUNCTUATION'
      ? { layerIndex: typingEngine.state.punctuationLayer, layerCount: puncLayers.length }
      : null
  );

  // Update History (CRITICAL for debounce)
  gamepadManager.updateLastButtons(frameInput);


}

// Start
requestAnimationFrame(loop);
