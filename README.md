# Molecule Studio

Draw any molecule from the Protein Data Bank as a technical illustration in your browser. It uses David Goodsell's flat colours and cone shadows, outlined with technical-drawing line weights. You can add redline dimensions, a scale bar, a legend and a title block, and point out residues in a colour of their own with callouts that name them. Proteins, DNA, RNA, lipids and detergents each get their own colours, and a membrane protein is drawn level in its membrane, with the membrane's faces as phantom lines and the lipids in front cut away. Choose what the drawing is for (a paper figure, a graphical abstract or slide, a design asset or a drawing sheet), and the stage frames exactly what the file will hold. Nothing is installed and nothing is uploaded: files are read and drawn on your own computer.

**Live: https://gil336699.github.io/molecule-studio/**

![Molecule Studio with HDAC8 (1T64) framed as a one-column paper figure](docs/app.png)

| Paper figure, 85 mm at 600 dpi | Drawing sheet, A4 with the drawing set |
| --- | --- |
| ![1T64 exported as a one-column TIFF](docs/paper-figure.png) | ![1T64 as an A4 drawing set with title block](docs/drawing-set.png) |

![HDAC8 (1T64) facing its inhibitor, with the zinc ligands Asp178, His180 and Asp267 and Tyr306 called out and the rest muted](docs/callouts.png)

*HDAC8 (1T64) facing trichostatin A. Notes name the residues that hold the active-site zinc (Asp178, His180, Asp267) and Tyr306; dashed leaders go to residues covered by others, and the rest of the molecule is muted.*

| Membrane planes, from an OPM file | Cutaway of a simulated bilayer |
| --- | --- |
| ![Bacteriorhodopsin (1C3W) as oriented by OPM, with its membrane's faces as phantom lines labelled outside and inside, 30.0 Å apart](docs/membrane-planes.png) | ![The M3 muscarinic receptor in a DPPC bilayer from MemProtMD, with the lipids in front of the protein cut away](docs/membrane-cutaway.png) |

*Left: bacteriorhodopsin (1C3W) with its archaeal lipids, as [OPM](https://opm.phar.umich.edu/) places it in the membrane; the phantom lines mark the hydrocarbon core. Right: the M3 muscarinic acetylcholine receptor (from 4U14) in a DPPC bilayer, from [MemProtMD](https://memprotmd.bioch.ox.ac.uk/)'s simulations; the lipids in front of the protein are cut away.*

## Run

You need Node 22 or later.

```bash
npm install
npm run dev
```

Then open the address it prints (http://localhost:5173/). To try the production build: `npm run build`, then `npm run preview`.

## Publish

Every push to `main` builds the app and publishes it to GitHub Pages (`.github/workflows/pages.yml`). Pages was turned on once with `gh api -X POST repos/gil336699/molecule-studio/pages -f build_type=workflow`. The app is static files with relative paths (`base: './'`), so it also runs from any folder on any web server.

## Layout

The page is a drawing sheet in the style of gil336699.github.io:

- **Title strip** across the top: the app, the sheet (the molecule's PDB ID and title, with a red dot when there are unsaved changes), status messages, and Open, Save, Export and **?**.
- **The drawing**: the molecule in the drawing space. When the export isn't the whole stage, its frame is shown with crop marks and its size, and what lies outside is veiled. The marks inside it are drawn at their real size against the molecule.
- **View strip** under the drawing: the view's number and name, the molecule's size along its own axes, the views (Front, Side, Top, Axo, Ligand), the drawing set, and Fit.
- **Panel** to the right, in three tabs:
  - **Molecule**: open a sample, fetch an entry by PDB ID or open a file; show or hide parts; colour; biological assembly; highlighted residues and their callouts.
  - **Look**: style presets, lines, shadows and colour.
  - **Sheet**: what the export is for, its size, the layout, the marks on the drawing, and the file.

The panel ends in a title block with the PDB ID (linked to RCSB), the atom count, the screen scale and the style.

## Help in the app

- Every control has a tooltip that says what it does and gives its shortcut. Controls that can't be used say why.
- The first visit opens a three-step quick start. **?** (or the ? key) lists every shortcut and the credits.
- Hovering over the molecule names the atom under the pointer: residue, number and insertion code, atom, chain and molecule.
- Adding a residue by number says when the file has no such residue, and that the numbers are the file's own, which can differ from UniProt's.
- Opening or exporting reports in the title strip. Routine messages fade. Problems stay until the next action, and their advice fits the numbers (for example: "That's 18 000 × 12 000 px; browsers can't save images over 16384 px a side").
- Before anything replaces unsaved work, the app asks in its own dialog. Leaving the page with unsaved changes asks too.

## Workflow

1. **Open a molecule.**
   - Pick a sample.
   - Type a PDB ID (such as 4HHB) and press Fetch: it downloads the entry's mmCIF from RCSB.
   - Or open, or drop, a `.pdb`, `.ent`, `.cif` or `.mmcif` file, gzipped or not.
2. **Turn it to the view you want.** Drag to turn it, press 1 to 4 for the principal views, or 5 to face the ligand.
3. **Point out residues** (Molecule › Highlights), if the figure is about some of them.
   - Press **Pick on the drawing** and click residues (click one again to drop it; Esc stops), or choose a chain, type a residue number and press Add.
   - Give a callout its own text (such as "catalytic Tyr306"), and press **Face** to turn the residue toward you.
   - Choose Note, Balloon or Label, and tick **Mute the rest** to pale everything else.
4. **Choose what the lines emphasise** (Look): every atom, each residue, or each chain. The outline stays heaviest, as in a technical drawing.
5. **Choose what the export is for** (Sheet). Each use sets the size, the file and the marks; you can change any of them after.
6. **Export** (⌘E). Save the project (⌘S) to open the same drawing again later. The project keeps the molecule file inside it when it came from your computer.

## Feature reference

### Export uses and sizes

| Use | Sizes | File | Frame | Marks |
| --- | --- | --- | --- | --- |
| Paper figure | One column 85 mm · one and a half 120 mm · two columns 180 mm | TIFF, 600 dpi, 7 pt lettering, white | Cropped close round the molecule and its marks | Dimensions, scale bar, legend |
| Abstract or slide | Elsevier abstract 1328 × 531 px · Cell Press abstract 1200 × 1200 px (TIFF, 300 dpi) · slide 16:9 1920 × 1080 px (PNG, 144 dpi) | TIFF or PNG | Fixed shape; frame the molecule in it, F fits | None |
| Design asset | Cut-out 2000 or 6000 px wide (PNG) · layered SVG 4000 px | PNG or SVG, no background | Cropped close round the molecule | None |
| Drawing sheet | A4 landscape 297 × 210 mm · A3 landscape 420 × 297 mm | PNG, 300 dpi | Fixed shape | All, with the title block |

The sources for these specs, checked on 2026-12-07:

- [Elsevier graphical abstracts](https://www.elsevier.com/researcher/author/tools-and-resources/graphical-abstract): at least 1328 × 531 px (width × height) at 300 dpi or more, as TIFF, EPS, PDF or MS Office files; it is shown in a 500 × 200 px box.
- [Cell Press graphical abstract guide](https://www.cell.com/pb/assets/raw/shared/figureguidelines/GA_guide.pdf): 1200 × 1200 px at 300 dpi, with Arial lettering of 8 to 12 pt. The guide refused automated downloads on 2026-12-08, so this was read from copies of it; check the guide itself before you submit.
- [Elsevier artwork types](https://www.elsevier.com/about/policies-and-standards/author/artwork-and-media-instructions/artwork-types): 300 dpi for halftones, 500 dpi for combination art (pictures with lines and lettering), 1000 dpi for line art.

Column widths differ by journal: Elsevier uses 90, 140 and 190 mm with 7 pt lettering (6 pt at least), and Science 57, 121 and 184 mm. The presets suit most journals, but check yours.

### Highlights and callouts

A highlighted residue is drawn in a strong colour of its own (saturation 0.85, against the chains' pastels), its carbons paler as everywhere else. **Mute the rest** mixes every other atom 70 % of the way to white, in the legend too. Each highlight can have a callout:

| Callout | On the drawing | In the legend |
| --- | --- | --- |
| Note (the default) | A leader from a dot on the residue, at a slant, to a short level shoulder and the residue's name, in a column beside the molecule | Not repeated |
| Balloon | A leader to a numbered circle beside the molecule | The number, colour and name |
| Label | The name over the residue, with a white halo; no leader | Not repeated |

A highlight without a callout is named in the legend. The callouts follow technical drawing practice, with a few choices of the app's own:

- **Leaders.** A leader that ends on a surface ends in a dot, as [ISO 128-2](https://standards.iteh.ai/catalog/standards/iso/ed38e2d0-844f-4eb5-97a9-8770b7a9acd6/iso-128-2-2022) gives for leader lines, five line widths across, the size [ISO 128-22:1999](https://standards.iteh.ai/catalog/standards/iso/225fb29c-8da9-432d-a5b9-9cfc021ac313/iso-128-22-1999) gave. Leaders are aimed at about 27° away from the molecule's middle, the app's choice; ISO asks only for more than 15° to the lines they meet. They end in a short level shoulder (ISO's reference line; here 10 line widths) with the name after it, and have a thin white casing so they read over the outlines.
- **Hidden residues.** A residue whose nearest atoms are all covered by others gets a dashed leader. This is the app's own sign, borrowed from hidden edges; ISO leaders are always continuous. The leader points at the nearest of its atoms that nothing covers, else the nearest.
- **Room.** Notes stand a line apart in a column on the side nearer their residue, the right-hand column beyond the height dimension. A crop keeps room for them, a fixed frame (an abstract, a slide) fits the molecule beside them, and the stage refits a crop that outgrows it.
- **Residue names and numbers** are the file's own (author numbering): "Tyr306" for an amino acid, "dA5" for a deoxynucleotide, and others as the file writes them ("SEP3"). The numbers can differ from UniProt's, for example when a tag or a mature chain shifts the count. The file's DBREF record (mmCIF `_struct_ref_seq`) pairs its numbers with UniProt's, and SEQADV (`_struct_ref_seq_dif`) lists single changes, such as engineered mutations and tags, with both numbers.
- **Face** turns the molecule so the residue's middle faces you, and names the view after the callout ("Facing catalytic Tyr306").
- **The drawing set** draws no callouts: its legend names every highlighted residue instead. A legend too long for the top-right view moves to a band under the four views, and the Sheet tab says when that leaves the views small.

### Membranes, lipids and nucleic acids

- **Lipids and detergents** are a part of their own, pale yellow by default, with their own colour, switch and legend row. They are known by their Chemical Component Dictionary codes (each one checked against the dictionary): phospholipids, sphingosine, sterols, fatty acids, monoolein, glycolipids, archaeal lipids and the alkanes built where only a tail is seen, and the detergents used to purify membrane proteins. A drug a structure was solved with stays a ligand.
- **OPM files.** [Orientations of Proteins in Membranes](https://opm.phar.umich.edu/) places a protein in the membrane and marks the hydrocarbon core's two faces with dummy atoms (DUM): N on the inner side, O on the outer. The app draws no dummy atoms; it turns the views so the membrane is level with its outer side up, and draws the faces.
- **Simulation files.** A bilayer is found from its lipids' phosphates (one per lipid; PO4 beads in Martini), at any tilt: the lipids' own direction gives the membrane's normal, and two flat sheets must each hold a quarter of the lipids or more. The planes are then the phosphate sheets, without sides, since a simulation box has no inside.
- **Membrane planes** (Sheet › On the drawing) are drawn as phantom lines: type 05 of [ISO 128-2](https://standards.iteh.ai/catalog/standards/iso/ed38e2d0-844f-4eb5-97a9-8770b7a9acd6/iso-128-2-2022), long-dashed double-dotted (long dash 24 line widths, gaps 3, dots 1), which ISO 128-24 gives for outlines of adjacent parts. They are labelled OUTSIDE and INSIDE when the file says which is which. Their distance is dimensioned left of the molecule. They are drawn when the membrane is level in the view (within 8°), as in Front and Side; seen at a slant a plane is not a line. They are on their own Membrane layer in SVG exports.
- **Bilayer cutaway** (Molecule › Parts), for a protein in a bilayer found from its lipids: the lipids whose middle is nearer you than the protein's middle are taken away, whole, so the protein shows in its membrane. It is a cutaway rather than a section: whole molecules go, so there are no cut faces. The cut is made on the graphics card for each view, so it turns with the molecule as you drag. Dimensions, callouts and the crop measure what is left.
- **Simulation programs' names.** Four-letter residue names (POPC, CHL1) are read whole. Water, ions and lipids as CHARMM, Martini and AMBER name them are sorted on ATOM records; on HETATM records the dictionary's meaning stands (CLA is chloride in CHARMM and chlorophyll a in the PDB). Ions in a simulation's water start hidden with the water. A blank chain takes its segment ID. GROMACS's made-up titles and trjconv's time stamps are left out of the title block.
- **Coarse-grained models** (Martini), known by amino acids without alpha carbons or lipids of few beads, are drawn as beads 2.35 Å in radius, half the Lennard-Jones size of a regular bead.
- **DNA and RNA.** A modified nucleotide is judged by its sugar, so it stays in its strand. Strands named by their sequence ("DNA (5'-D(*CP*GP*...)-3')") are called DNA or RNA, and strands of the same name are told apart by their chains.

### Files

| Format | What it holds |
| --- | --- |
| PNG | The framed drawing, with its resolution in a pHYs chunk so layout programs place it at its size. |
| TIFF | The same, compressed without loss (Deflate with the horizontal predictor), RGB, or RGBA for cut-outs, with its resolution. |
| SVG | Each kind of mark (dimensions, membrane planes, callouts, scale bar, legend, view titles, title block) as vector lines and text on its own Inkscape, Illustrator or Affinity layer, over the molecule picture. Dashed leaders use `stroke-dasharray` and label halos use `paint-order`. Prints carry their size in mm or in. |
| SVG, molecule in layers | The molecule as four pictures on their own layers: flat colour, shadow (black, its opacity the darkening), depth fade and lines. Stacked with normal blending they give the drawing back: on average within 0.24 of a level in 255, measured on 1T64. |
| Project (`.molecule.json`) | The molecule (by sample, PDB ID, or the file itself), every look, sheet and export setting, and the view. Old project files open with today's defaults for anything new. Bad values are dropped, and a file that can't be opened says why. |

### Styles (Look)

| Style | Lines | Shadows |
| --- | --- | --- |
| Technical drawing | Technical-drawing lines: outline heaviest, then the lines between chains, then folds and steps in depth inside | Goodsell's cone shadows |
| Molecule of the Month | Illustrate's contour, subunit and residue outlines, as on PDB-101 | Cone shadows |
| Black and white | Ink outlines round every atom on white, after Goodsell and Olson 1992 | None |
| Flat silhouette | Colour and one outline round the molecule, for icons and small sizes | None |
| Deep shadows and fog | Technical-drawing lines | Darker, longer shadows, and atoms that fade toward the back, for big complexes |

## Controls

| Tab | Section | Controls |
| --- | --- | --- |
| Molecule | Molecule | Samples, PDB ID and Fetch, Open a file |
| | Parts | A row per molecule (or per chain): show, colour, name. Ligands, lipids or detergents, ions, water and hydrogens; Bilayer cutaway, for a protein in a simulated bilayer |
| | Colours | By molecule, chain, one colour or element; single hue; reset colours |
| | Biological assembly | The atoms as written, or an assembly the file defines, such as a 60-copy virus shell |
| | Highlights | Pick on the drawing; chain, residue number and Add. Per residue: colour, callout text, Callout, Face, remove. Callouts: Note, Balloon or Label; Mute the rest |
| Look | Style | Technical drawing, Molecule of the Month, Black and white, Flat silhouette, Deep shadows and fog (marked "edited" once changed) |
| | Lines | Drawing model: emphasise (every atom, each residue, each chain), line weight, outline ×, chain lines ×, folds. Illustrate model: line weight, contour, chain and outline |
| | Shadows | On or off, darkest, reach |
| | Colour | Strength, carbon, fade toward the back, ink colour, background colour |
| Sheet | Export for | Paper figure, abstract or slide, design asset, drawing sheet; size; Export; Save project |
| | Layout | One view or the drawing set (top, front, right side and axonometric in third-angle projection, at one scale) |
| | On the drawing | Dimensions, membrane planes, scale bar, legend, title block; lengths in Å or nm |
| | Size and file | Format; frame (fit molecule, fixed size, whole view); width and unit (mm, in, px); height; resolution; lettering in pt; scale; line weight (as on screen, or 0.10 to 0.35 mm); no background; molecule in layers |

## Keyboard shortcuts

| Keys | Does |
| --- | --- |
| Drag | Turn the molecule |
| Shift-drag, right-drag, two fingers | Move it |
| Scroll, pinch | Zoom about the pointer |
| Double-click | Fit it in the frame |
| Click, while picking residues | Highlight the residue, or drop it |
| Esc | Stop picking residues |
| ← → ↑ ↓ | Turn by 10° |
| Shift ← → ↑ ↓ | Move |
| + − | Zoom |
| 1 2 3 4 | Front, side, top, axonometric |
| 5 | Turn the ligand to face you |
| S | One view or the drawing set |
| F | Fit |
| D B L T | Dimensions, scale bar, legend, title block |
| ⌘O | Open a file |
| ⌘S | Save the project |
| ⌘E | Export |
| ? | Help |

## How it works

- **Reading files.** A Web Worker reads PDB and mmCIF files (gzipped or not) into flat typed arrays. It keeps the first model, and keeps one alternate location of each residue. Residues are counted by chain, number, insertion code and name. Each atom is sorted into protein, nucleic acid, ligand, ion, water or lipid; modified residues such as phosphoserine count as part of their chain. A membrane comes from OPM's dummy atoms or from a bilayer of lipids (above). Biological assemblies are built from the file's operators.
- **Drawing.** three.js draws every atom as a sphere impostor into a float G-buffer (depth, atom, normal), at twice the screen's resolution or more. Then three passes:
  - **Shadows.** Goodsell's cone shadows are sampled over the 316-point grid Illustrate uses.
  - **Lines.**
    - The drawing model inks steps in depth and folds in facing, grouped by atom, residue or chain.
    - The lines between chains are drawn wider.
    - A jump-flood pass gives the round-cornered outside outline, the heaviest line, after Kulkarni's variable line weights.
    - The Illustrate model reimplements its contour, subunit and residue outlines.
  - **Compose.** Flat colour, shadow and depth fade, then ink. The result is averaged down by area.
- **One plan for screen and file.** One function plans the export: its frame on the stage, its pixel size, and the size of a sheet unit on screen and in the file. The overlay (dimensions, scale bar, legend, view titles, title block) is one list of items. The stage draws it as SVG; the export paints it on a canvas for PNG and TIFF, or writes it as SVG. The stage shows the export truly, lettering size included.
- **Callouts.** For each highlighted residue the app turns its atoms into the view and takes the nearest one whose front is not under another atom's sphere at that point (checking the nearest 12). The leader's end, the residue's top for a label, and the side for its note come from there; the notes are then spaced a line apart within the molecule's height. On the 60-copy virus shell (94,620 spheres) five callouts take 6 ms.
- **Exports.** Exports are rendered in tiles with a margin as wide as the shadows reach, supersampled 2×. While a picture is being made, the engine holds any change from the screen (a drag, a new look, a new molecule) until it is done, so every tile shows the same drawing.

**An honest note on its limits.** This is a reimplementation of Illustrate's method, not Illustrate's code. On the HDAC8 picture the share of outline pixels was 5.0 % here against 5.5 % in the reference. The colour rule and the default shadow, saturation and outline settings were measured on one picture in Goodsell's style: the HDAC plate of PDB-101 Molecule of the Month 285, drawn by Damanski, Munguía Salazar, Shah and Snape with Goodsell and Burley (2023). It gives one hue per molecule, carbon paler. Illustrate's own examples use other values (darker shadows, for one), and illustrators pick colours by hand for each picture, so treat the presets as a start.

## Known limits

Measured in headless Chrome 158 (ANGLE on Metal) on an M1 Max, with a 2016 × 1426 px drawing:

| Molecule | Spheres | Opens in | Final draw | Draft (while turning) |
| --- | --- | --- | --- | --- |
| 1T64 HDAC8 | 5,706 | 0.43 s | 9.7 ms | 7.4 ms |
| 1AON GroEL–GroES | 58,870 atoms | 0.97 s (fetched) | 11.1 ms | 8.3 ms |
| 1A34 virus shell, 60 copies | 94,620 | 0.52 s | 11.5 ms | 8.4 ms |

| Export | Pixels | Time |
| --- | --- | --- |
| Paper figure, 85 mm at 600 dpi, TIFF | 2008 × 1583 | 0.3 s |
| Paper figure, 180 mm at 600 dpi, TIFF | 4252 × 2830 | 1.1 s |
| Cut-out, 6000 px wide, PNG | 6000 × 3411 | 1.4 s |

- **Image size.** Browsers can't save images over 16384 px a side or about 134 million pixels; the app says so before you export.
- **Shadow reach.** Very large exports of small molecules with long shadows can need more room per tile than a graphics card holds; the app then asks for a smaller export or a shorter reach.
- **Assemblies.** These are built per author chain. In an mmCIF file, an assembly row that copies only some label chains of an author chain (a ligand, say) copies the whole author chain.
- **Spheres.** More than 3 million spheres are refused, to protect graphics memory.
- **Occupancy.** Atoms are drawn whatever their occupancy, as the first alternate position of each residue. Atoms modelled at zero occupancy (often lysine side chains) are drawn like the rest, and parts modelled at half occupancy can overlap once an assembly is built: in 1A34 the RNA, modelled as two half-occupancy strands on each site, is drawn twice.
- **Counts.** The molecule panel counts water as atoms, not molecules.
- **Names.** Ligand names come from the file and are used in the legend when they are short; ions keep their element symbols. In a figure for a paper, check the legend against the paper: 1T64's sodium sites are monovalent-cation sites where potassium activates the enzyme ([Gantt et al. 2010](https://pmc.ncbi.nlm.nih.gov/articles/PMC2825397/)), so label them as modelled.
- **Callouts.**
  - A residue counts as hidden when the middle of each of its nearest atoms is covered; an atom covered only at its edge counts as seen.
  - Leaders are not routed round each other: many callouts to residues close together can fan out from nearly one point, and leaders to the right-hand column cross the height dimension. ISO 128-22 asks that leaders not cross other leaders or dimension values, so check a crowded figure, or turn the dimensions off.
  - In an assembly every copy of a residue is coloured, but each highlight has one callout, to the nearest copy in view.
  - Callouts are drawn on single views only.
- **Membranes.**
  - Entries fetched by PDB ID carry no membrane: the PDB doesn't record one. Open the entry's file from OPM to draw its planes.
  - A bilayer is found only when it is flat, as in a simulation box; a curved membrane, a vesicle or a detergent micelle is not one. The few lipids bound in a crystal structure are drawn, but make no membrane and no cutaway.
  - The planes are drawn only where the membrane is level in the view: not in the Top and Axonometric views, and not in a biological assembly, whose copies turn by their own operators.
  - AMBER's Lipid21 writes a lipid as a head residue between two tail residues, so the cutaway takes each piece by its own middle, and a head can stay while its tails go.
  - Coarse-grained beads are all drawn at a regular Martini bead's size. Martini 3's small and tiny beads (0.41 and 0.34 nm, in rings and cholesterol) are smaller, so those parts look too big; a PDB file doesn't say which bead is which.
  - Lipid names in the legend are the file's own: MemProtMD's atomistic files cut DPPC to DPP.
- **Not tested:** Safari, Firefox, real touch screens, and opening the SVG and TIFF files in Illustrator, Affinity or Photoshop, including the dashed leaders and label halos.

## Development

```bash
npm run dev        # the app, with hot reload
npm test           # unit tests (Vitest)
npm run lint       # ESLint, zero warnings
npm run build      # type-check and build into dist/
```

| Folder | Holds |
| --- | --- |
| `src/molecule/` | Reading PDB and mmCIF, the structure and what kind each atom is, membranes (from OPM's dummy atoms or a bilayer's lipids), appearance (colours, radii, the draw list, the cutaway), highlighted residues, principal axes |
| `src/illustrate/` | Recipes: the look's settings and the style presets |
| `src/render/` | The WebGL engine and its shaders |
| `src/lib/` | File formats (PNG, TIFF, SVG, project), units, marks, membrane planes, callouts, the sheet plan and overlay, the drawing set, export uses |
| `src/worker/` | The file-reading worker and its messages |
| `src/app/` | Samples, fetching from RCSB, descriptions of molecules for the panel and hover |
| `src/components/` | The interface |
| `test-fixtures/` | Small real files for the tests |
| `local/` | Not in git: QA scripts and private files |

### Sample structures

All PDB data are free of copyright (CC0 1.0).

| Entry | Molecule | Reference |
| --- | --- | --- |
| 1T64 | Human HDAC8 with trichostatin A | Somoza JR et al. (2004) *Structure* |
| 4HHB | Deoxy human haemoglobin | Fermi G, Perutz MF, Shaanan B, Fourme R (1984) *J Mol Biol* |
| 1CRN | Crambin | Teeter MM (1984) *PNAS* |
| 1BNA | B-DNA dodecamer | Drew HR et al. (1981) *PNAS* |
| 1A34 | Satellite tobacco mosaic virus | Larson SB, Day J, Greenwood A, McPherson A (1998) *J Mol Biol* |

## License

MIT; see [LICENSE](LICENSE). Credits for Illustrate, the colour rule, the line recipe and the sample data are in [NOTICE.md](NOTICE.md).
