# uywng Chwktela

![uywng Chwktela Logo](public/chwktela_icon_small.png)

A gamepad-only [Kalob](https://kalob-lang.github.io) text editor designed for efficient, controller-based writing and text manipulation.

## Overview
**uywng Chwktela** reimagines text entry by mapping typing, navigation, and editing commands to a standard gamepad controller. It features a modal interface similar to console text editors but optimized for thumbs, allowing for (hopefully) high-speed input and precise control without a keyboard.

## Features
- **Gamepad Typing**: Direct character entry via joystick directions.
- **Modes**:
  - **Editor**: Standard text composition.
  - **Overview**: Grid-based navigation of document parts.
  - **Visual Select**: Precise text selection and manipulation.
  - **Search Menu & Finding**: Top-left interactive search field for forward/reverse part and book searches with persistent queries and Visual Select integration.
  - **Games Menu & Story Solver**: Built-in puzzle game where linear stories with `[answer|clue]` blanks are knotted via the Backbite algorithm over occupied grid cells for orthogonal or diagonal linking.
  - **Spellcheck Menu & Checking**: Segment-level Kalob spellchecking powered by `kalob-spell`, with custom `ignore_words` / `add_words` lists and interactive error navigation.
  - **Gutter**: Bottom bar for file management, games, search, settings, spellchecking, and gamepad configuration.
- **Persistence**: Auto-saves content and settings to LocalStorage.
- **Undo/Redo**: Robust history system saved to SessionStorage.
- **Citations**: Atomic citation tags `{{cite:x,y}}` with jump navigation support.

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/kalob-lang/chwktela.git
   cd chwktela
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the development server:
   ```bash
   npm run dev
   ```

4. Open `http://localhost:5173` (or the port shown) in your browser.
   *Ensure a gamepad is connected before pressing any buttons to initialize input.*

## Controls

### General
- **Modifier (North / Y)**: Hold to access secondary layers

### Editor Mode
- **Left Stick / Right Stick**: Character Entry
- **D-Pad Left/Right**: Cursor Movement (Character)
- **D-Pad Up/Down**: Cursor Movement (Line)
- **South (A)**: Space
- **East (B)**: Enter
- **West (X)**: Delete Forward
- **L2**: Backspace
- **R2**: Tab
- **L3/R3**: Shift / Caps Lock (Toggle)
- **Select (Tap)**: Toggle Overview Mode
- **Select (Hold) + D-Pad**: Switch to Adjacent Part (Left / Right / Up / Down)
- **Modifier + D-Pad Left/Right**: Word Navigation
- **Modifier + D-Pad Up**: Home / Top of Part
- **Modifier + D-Pad Down**: End / Bottom of Part
- **Modifier + L2**: Delete Word Backwards
- **Modifier + L3/R3**: Paste from Clipboard
- **Modifier + RB**: Enter Visual Select Mode
- **Modifier + LT**: Undo
- **Modifier + RT**: Redo

### Typing Layers

#### Base Mode (No Trigger)
| Stick | N | NW | NE | SW | SE | S |
|-------|---|----|----|----|----|---|
| Left  | h | y  | r  | n  | m  | l |
| Right | q | k  | p  | t  | s  | c |

#### Left Trigger Held
| Stick | N | NW | NE | SW | SE | S |
|-------|---|----|----|----|----|---|
| Left  | : | i  | ,  | x  | o  | a |
| Right | - | v  | _  | e  | u  | w |

#### Right Trigger Held
| Stick | N | NW | NE | SW | SE | S |
|-------|---|----|----|----|----|---|
| Right | . | g  | b  | d  | z  | j |

*Left stick stays on base consonants when Right Trigger is held.*

#### Both Triggers Held — Punctuation / Numbers / Symbols
Hold both **LT + RT** to access the `PUNCTUATION` layers defined by the active writing system (punctuation, numbers/math, and symbols).
- **Rotate Layers (`LT + RT + Y`)**: While holding both triggers, click **Y (North)** to cycle forward through the punctuation layers (wrapping from the last layer back to the first).
- The joystick wheels update to show the active layer, and the focus bar indicator displays a row of circles (`fa-circle`), highlighting the active layer (`fa-circle-dot`).

### Overview Mode
- **D-Pad**: Grid Navigation
- **South (A)**: Enter Selected Part
- **Modifier + B**: Follow Link (if valid)

### Visual Select Mode
- **D-Pad**: Expand/Shrink Selection
- **West (X)**: Cut
- **South (A)**: Copy

### Search (`SEARCH_MENU` & `FINDING` Modes)
- **Open**: Click the magnifying glass icon (`fa-magnifying-glass`) next to the Case Mode icon (before the Check Mode icon) or select it in Gutter Mode to open the **Search Menu** (`SEARCH_MENU`).
- **Search Menu (`SEARCH_MENU`)**:
  - **Search Part**: Enter `FINDING` mode scoped to the current part.
  - **Search Book**: Enter `FINDING` mode scoped to all parts in the book.
  - **Done**: Return to `GUTTER` mode.
- **Finding Mode (`FINDING`)**: Opens a top-left gutter with the **Part / Book** toggle, the active search field (with cursor focused inside so gamepad sticks/triggers/punctuation/case layers type directly into the query), and (once a search runs) a `current / total` match counter. Queries persist across menu exits unless cleared; entering from Visual Select mode with an active selection replaces the search field with the selected text.
  - **East (B) / RB**: Perform search forward, jump to the next nearest match, update `current / total`, and place the editor cursor immediately after the match.
  - **West (X) / LB**: Perform search in reverse, jump to the previous nearest match, update `current / total`, and place the editor cursor immediately before the match.
  - **D-Pad Left / Right**: Move cursor inside the search field.
  - **North (Y)**: Clear the search field and reset `current / total` counts (`Both Triggers + Y` rotates punctuation layers).
  - **South (A)**: Exit `FINDING` mode and enter `EDITOR` mode immediately at the target match location.
  - **Start**: Exit `FINDING` mode and return to `SEARCH_MENU`.

### Games Menu, Story Solver & Captain Crawl (`GAME_MENU`)
- **Open**: Click the space-awesome icon (`fa-brands fa-space-awesome`) to the left of the gamepad icon in the bottom bar (turns blue while a game is active).
- **Settings**:
  - **Connections**: `Orthogonal Only` (4 neighbors) vs `Orthogonal & Diagonal` (8 neighbors) for Story Solver.
  - **Crawl Difficulty**: Target scroll speed for Captain Crawl (`Easy`: 8 WPM, `Medium`: 16 WPM, `Hard`: 26 WPM).
  - **Blanks**: `Answer`, `Clue`, or `Empty`. In Story Solver, controls ghost text in blanks; in Captain Crawl, `Answer` renders complete sentences, `Clue` shows hints inline where typed words go, and `Empty` shows blank spaces deduced from context.
  - **Writing System**: Select which script's level pack (`src/games/gameLevels*.json`, such as `Latin` or `Abugida`) to browse and play.
  - **Play Story Solver / Play Captain Crawl / Exit Level**: Opens the Level Browser for Story Solver or Captain Crawl, or exits an active level back to the Level Browser (`Exit Level`).
- **Level Browser (`OVERVIEW`)**:
  - Both games share the same levels using simple text syntax: part name on line 1, body below, `[answer|clue]` fill-in-the-blanks, and `---` on its own line between parts.
  - **South (A)**: Play an existing level, or open an empty cell in standard Editor Mode to author a new level.
  - **West (X) Hold**: Open an existing level in Editor Mode to edit it instead of deleting.
  - **East (B)**: Submit the selected level to GitHub (`kalob-lang/chwktela`) as a pre-filled Issue ticket or web PR edit.
  - **Badges**: Story Solver shows silver `+` (`fa-plus`, Orthogonal) or gold `*` (`fa-asterisk`, Diagonal); Captain Crawl shows bronze, silver, or gold trophy (`fa-trophy`) badges for hitting Easy (8 WPM), Medium (16 WPM), or Hard (26 WPM) speeds.
- **Story Solver Player (`OVERVIEW` & `EDITOR`)**:
  - Splits levels on `---` and scrambles them into a gapless Hamiltonian knot over exact `N` occupied cells via Backbite (supporting primes like 7, 11, 13).
  - In `OVERVIEW`, arriving/leaving citations render as glowing blue lines with animated start-to-finish pulses regardless of correctness; delete and rename controls are disabled.
  - In `OVERVIEW`, `fa-square-share-nodes` next to the spellcheck icon turns red (`0` correct) &rarr; yellow (with count badge) &rarr; green (all citations correct). In both `OVERVIEW` and `EDITOR`, the spellcheck icon counts empty/incorrect/misspelled blanks and turns green when all blanks are solved.
  - In `EDITOR`, only citation slots (`citation-arriving`, `citation-leaving`) and fill-in-the-blank slots are editable; D-Pad jumps between them in order. Press **Select** on a citation slot to cite an allowed neighbor in `OVERVIEW` with **B** (which automatically syncs the reciprocal arriving/leaving citation on the partner part), **LB** / **X** on a citation slot to clear the connection on both parts, **Y+B** to follow a citation, and **Select + D-Pad** to switch adjacent parts.
  - Completing all connections and blanks zooms out in `OVERVIEW`, plays a sparkly pulse across the solved path, and displays elapsed time and total mistakes.
- **Captain Crawl Player (`EDITOR`)**:
  - Strips part titles and `---` separators, merges all parts into one continuous story, and word-wraps uniformly (~32 chars per line) in a double-spaced prompt + editable line layout.
  - Scrolling stays frozen until the first character is typed. Mistakes use **non-advancing typo lock** (flashing red on the visualizer wheel and gutter status bar with a light buzz while holding the cursor in place so no Backspace is needed).
  - Staying in the bottom half of the viewport activates `2x` / `3x` **Zone Multipliers**, and finishing a line at the bottom edge triggers a **Surge Bonus** (bonus score + page jump down + gold flash + rumble). Unfinished lines entering the top 20% trigger a crimson top-border urgency wash and rhythmic rumble pulse; if the active unfinished prompt line scrolls off and truncates at the top edge, the run ends in Game Over.

### Spellcheck (`SPELLCHECK_MENU` & `CHECKING` Modes)
- **Enable**: Toggle **Spellcheck** in Settings. When enabled, the Check Mode icon (`fa-circle-check` / `fa-circle-exclamation`) appears next to the Case Mode icon in the bottom bar (with a lower-right error count badge in Editor Mode).
- **Script Conversion (`src/scripts/`)**: Non-Latin writing systems (such as **Abugida**) are converted back to Latin before spellchecking while preserving exact character-span offsets for error highlighting and replacements, and correction suggestions in the dropdown are converted back to the active script before display/application.
- **Highlights & Badges**: Unrecognized Kalob lexemes and invalid `u`-glued compound segments are shown in red boxes in Editor and Checking modes; Overview Mode outlines parts with errors in red and displays an error count badge in the lower-right corner.
- **Spelling Menu (`SPELLCHECK_MENU`)**: Open by clicking the Check Mode icon or selecting it in Gutter Mode (right from Book, or left from Export Logs / Gamepad):
  - **Ignore Words** / **Add Words**: Opens a newline-separated editor backed by `localStorage` (`ignore_words` / `add_words`). Press **South (A)** to save (instead of inserting a space) or **Select** to cancel.
  - **Check Book Spelling** / **Check Part Spelling**: Enters Checking Mode at the first error in the book or current part, displaying a top-left **Part / Book** toggle gutter with `current / total` error count and a corrections dropdown below the active segment.
- **Checking Mode (`CHECKING`)**:
  - **D-Pad Left / Right**: Navigate between errors in the active scope (part or book)
  - **D-Pad Up / Down**: Navigate corrections in the dropdown (or `No Corrections` if none match)
  - **RB**: Replace erroneous segment with selected correction and move to next error
  - **North (Y)**: Add erroneous word to `ignore_words` and move to next error
  - **West (X)**: Delete erroneous segment and exit to Editor Mode
  - **South (A)**: Replace erroneous segment with a space and exit to Editor Mode
  - **East (B)**: Replace erroneous segment with a newline and exit to Editor Mode
  - **LB**: Backspace the last character of the erroneous word and exit to Editor Mode
  - **Start**: Return to the Spelling Menu (`SPELLCHECK_MENU`)
  - **Select**: Exit Checking Mode and return to Overview Mode

## Custom Mappings

You can define custom input mappings by creating a `.json` file in `src/mappings/`. The format uses these layers:

```json
{
    "STARTING_BOOK_NAME": "book",
    "STARTING_MAIN_NAME": "new",
    "STARTING_PART_NAME": "part one",
    "STAGING_BRACKETS": "⟦⟧",
    "CASE_MODE": "upper",
    "BASE": {
        "LEFT": {
            "NORTH": "h",
            "NORTH_WEST": "y",
            "NORTH_EAST": "r",
            "SOUTH_WEST": "n",
            "SOUTH_EAST": "m",
            "SOUTH": "l"
        },
        "RIGHT": {
            "NORTH": "q",
            "NORTH_WEST": "k",
            "NORTH_EAST": "p",
            "SOUTH_WEST": "t",
            "SOUTH_EAST": "s",
            "SOUTH": "c"
        }
    },
    "LEFT_TRIGGER": {
        "LEFT": { ... },
        "RIGHT": { ... }
    },
    "RIGHT_TRIGGER": {
        "RIGHT": { ... }
    },
    "PUNCTUATION": [
        {
            "LEFT": { ... },
            "RIGHT": { ... }
        }
    ]
}
```

### Mapping Keys

- **STARTING_BOOK_NAME / STARTING_MAIN_NAME / STARTING_PART_NAME**: Default names for new books, main parts, and sub-parts.
- **STAGING_BRACKETS**: Characters shown around pending input (e.g. `⟦h⟧`).
- **CASE_MODE**: Controls how toggling case mode with `L3`/`R3` (`0` = default, `1` = next character, `2` = continuous lock) behaves. Defaults to `"upper"` if omitted:
  - **`"upper"`**: Standard uppercase mode. Converts typed letters in the mapping to uppercase whenever `caseMode` is `1` (single character, `fa-arrow-up` indicator) or `2` (continuous, `fa-circle-up` indicator).
  - **`"break"`**: Combining-mark break mode. Cancels the preceding-letter check on 2-codepoint normal-glyph + combining-mark mappings so the full 2-codepoint string is entered instead of only the combining mark — once in `caseMode` `1` (`fa-xmark` indicator) and continuously in `caseMode` `2` (`fa-circle-xmark` indicator).
- **BASE**: Character maps for left and right sticks in default mode.
- **LEFT_TRIGGER**: Character maps when left trigger is held.
- **RIGHT_TRIGGER**: Character map for the right stick when right trigger is held.
- **PUNCTUATION**: An array of `{ LEFT, RIGHT }` character map layers (or a single object) used when both triggers are held. While holding both triggers, clicking **Y** rotates through the layers (wrapping back to the first layer).

> **Combining-Mark Mappings**: Whenever a mapping entry contains two glyphs where one is a normal glyph and the other is a combining mark (such as `◌̱` or `ı̂`), triggering it enters the full 2-codepoint string when there is no preceding letter, and enters only the combining mark when a preceding letter (including a letter that already has combining marks) immediately precedes the cursor — unless `"CASE_MODE": "break"` is active (`caseMode` `1` or `2`).

### Script Converters for Spellchecking (`src/scripts/`)

Spellchecking and `kalob-spell` operate on Latin Kalob lexemes. Whenever you add a custom mapping at `src/mappings/<Name>.json`, you should also provide a bidirectional conversion path between Latin and that script so spellchecking, error highlighting, `ignore_words` / `add_words`, and dropdown corrections work in your script:

1. **Auto-discovered Script Module**: Create `src/scripts/<Name>Script.js` exporting a converter object (default export or named export alongside `export const scriptName = '<Name>'`). `ScriptRegistry.js` automatically loads all `*Script.js` files matching the mapping name (same `<Name>` as `src/mappings/<Name>.json`).
2. **Programmatic Registration**: Alternatively, register a converter at runtime with `registerScript('<Name>', converter)` from `src/scripts/ScriptRegistry.js`.
3. **Converter Interface**:
   - `toLatin(text)`: Converts text in the target script to Latin Kalob.
   - `toLatinWithMap(text)` *(recommended for scripts with multi-character glyphs, combining marks, or delimiters)*: Returns `{ text, spanMap }`, where each index `i` of the returned Latin `text` maps to `{ start, end }` in the original script string so red error boxes and replacements (`RB`, `X`, `A`, `B`, `LB`) align cleanly to the original glyphs. If omitted, `ScriptRegistry` wraps `toLatin` with a fallback span map.
   - `fromLatin(latinText)`: Converts Latin correction suggestions from `kalob-spell` back into the target script for the Checking Mode dropdown and replacement.

4. **Game Levels (`src/games/gameLevels<Name>.json`)**: To support a custom script in Story Solver and Captain Crawl's **Writing System** selector, add `src/games/gameLevels<Name>.json` with `"metadata": { "writingSystem": "<Name>", "font": "<Font>" }` and translated level parts (matching `src/games/gameLevels.json` / `src/games/gameLevelsAbugida.json`).

#### Built-in `Abugida` Converter (`src/scripts/AbugidaScript.js`)
- **Latin → Abugida (`convertToAbugida` / `convertToCypher` / `convertChunk`)**: Uses the sequential cypher and combining vowel diacritic maps (`cypherMap`, `vowelDiac`), inserting onset anchor `ı` for vowel-initial syllables and applying the `:` shortcut for onset `u` (`ı\u0308` → `:`).
- **Abugida → Latin (`convertFromAbugida` / `decodeCypher` / `convertFromAbugidaWithMap`)**: NFD-normalizes clusters so aspiration marks (`U+0331`) precede vowel diacritics, expands `:` to `u`, merges onset-anchored vowels (`ı` + diacritic), unwraps quotes (`« ... »` / `｢ ... ｣`) and noun delimiters (`⟨ ... ⟩`), leaves untransliterated uppercase proper nouns and `{{cite:x,y}}` tags intact, and preserves original UTF-16 character spans.

## Roadmap

- [x] Home/End/Top/Bottom navigation keys
- [x] In Editor Mode, part navigation using Select + D-Pad
- [x] Add a joystick layer for symbols/numbers
- [x] New Modes: SPELLCHECK_MENU, CHECKING
- [x] New Modes: SEARCH_MENU, FINDING
- [x] New Modes: GAME_MENU, STORY_SOLVER
- [ ] New Modes: OPENING_CRAWLER
- [ ] Allow parts to be external links to websites that load in an iframe

## License
[ACSL](LICENSE)
