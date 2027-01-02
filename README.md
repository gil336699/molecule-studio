# Molecule Studio

Draw any molecule from the Protein Data Bank as a technical illustration in your browser. It uses David Goodsell's flat colours and cone shadows, outlined with technical-drawing line weights, whether the molecule is drawn as atoms, sticks, a cartoon or a surface. You can add redline dimensions, a scale bar, a legend and a title block, and point out residues in a colour of their own with callouts that name them. Colours follow the roles Goodsell gives molecules, measured on 61 of his Molecule of the Month pictures, and parts that touch are kept apart, also for colour-blind readers. A membrane protein is drawn level in its membrane, with the membrane's faces as phantom lines and the lipids in front cut away. Choose what the drawing is for (a paper figure, a graphical abstract or slide, a design asset or a drawing sheet), and the stage frames exactly what the file will hold. Nothing is installed and nothing is uploaded: files are read and drawn on your own computer.

**Live: https://gil336699.github.io/molecule-studio/**

![Molecule Studio demo: typing 2MS2 in the PDB ID box and pressing Fetch opens the bacteriophage MS2 coat protein from RCSB. Biological assembly › Assembly 1 · 60 copies builds the whole capsid, 180 proteins and 173,700 atoms, and Fit frames it with its redline dimensions, 278.5 by 290.7 Å. Colour by › Chain gives chains A, B and C their own tints, which shows the capsid's pattern. In the Sheet tab, Export saves a TIFF 85 mm wide at 600 dpi.](docs/demo.gif)

The demo plays at the app's real speed. [Watch it in HD (MP4)](docs/demo.mp4).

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

Every push to `main` runs lint and the tests, then builds the app and publishes it to GitHub Pages (`.github/workflows/pages.yml`). If a check fails, the live site stays as it was. Pages was turned on once with `gh api -X POST repos/gil336699/molecule-studio/pages -f build_type=workflow`. The app is static files with relative paths (`base: './'`), so it also runs from any folder on any web server.

## Layout

The page is a drawing sheet in the style of gil336699.github.io:

- **Title strip** across the top: the app, the sheet (the molecule's PDB ID and title, with a red dot when there are unsaved changes), status messages, and Open, Save, Export and **?**.
- **The drawing**: the molecule in the drawing space. When the export isn't the whole stage, its frame is shown with crop marks and its size, and what lies outside is veiled. The marks inside it are drawn at their real size against the molecule.
- **View strip** under the drawing: the view's number and name, the molecule's size along its own axes, the views (Front, Side, Top, Axo, Ligand), the drawing set, and Fit.
- **Panel** to the right, in three tabs:
  - **Molecule**: open a sample, fetch an entry by PDB ID or open a file; how to draw it (atoms, backbone or surface); show or hide parts; colour; biological assembly; highlighted residues and their callouts.
  - **Look**: style presets, lines, shadows and colour.
  - **Sheet**: what the export is for, its size, the layout, the marks on the drawing, and the file.

The panel ends in a title block with the PDB ID (linked to RCSB), the atom count, the screen scale and the style. A file that gives no PDB ID takes it from its name when the name starts with one (`1c3w-opm.pdb` is 1C3W); otherwise the block shows the file's name.

## Help in the app

- Every control has a tooltip that says what it does and gives its shortcut. Controls that can't be used say why.
- The first visit opens a three-step quick start. **?** (or the ? key) lists every shortcut and the credits.
- Hovering over the molecule names the atom under the pointer: residue, number and insertion code, atom, chain and molecule.
- Adding a residue by number says when the file has no such residue, and that the numbers are the file's own, which can differ from UniProt's.
- Opening or exporting reports in the title strip. Routine messages fade. Problems stay until the next action, and their advice fits the numbers (for example: "That's 18 000 × 12 000 px; browsers can't save images over 16384 px a side").
- Before anything replaces unsaved work, the app asks in its own dialog, also when you changed the drawing while a molecule was still loading (only turning or zooming it doesn't count). Back closes an open dialog before it leaves the page. Leaving the page with unsaved changes asks too.

## Workflow

1. **Open a molecule.**
   - Pick a sample.
   - Type a PDB ID (such as 4HHB) and press Fetch: it downloads the entry's mmCIF from RCSB.
   - Or open, or drop, a `.pdb`, `.ent`, `.cif` or `.mmcif` file, gzipped or not.
2. **Choose how to draw it** (Molecule › Draw as): every atom as a sphere, ball and stick, sticks, a cartoon, a tube, pipes, or a surface.
3. **Turn it to the view you want.** Drag to turn it, press 1 to 4 for the principal views, or 5 to face the ligand.
4. **Point out residues** (Molecule › Highlights), if the figure is about some of them.
   - Press **Pick on the drawing** and click residues (click one again to drop it; Esc stops), or choose a chain, type a residue number and press Add.
   - Give a callout its own text (such as "catalytic Tyr306"), and press **Face** to turn the residue toward you.
   - Choose Note, Balloon or Label, and tick **Mute the rest** to pale everything else.
5. **Choose what the lines emphasise** (Look): every atom, each residue, or each chain. The outline stays heaviest, as in a technical drawing.
6. **Choose what the export is for** (Sheet). Each use sets the size, the file and the marks; you can change any of them after.
7. **Export** (⌘E). Save the project (⌘S) to open the same drawing again later. The project keeps the molecule file inside it when it came from your computer.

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

### Ways of drawing

![HDAC8 (1T64) drawn eight ways in the same style: spacefill, ball and stick, sticks, cartoon, tube, pipes and planks, molecular surface and smooth surface](docs/representations.png)

*HDAC8 (1T64) in Molecule › Draw as, front view, Technical drawing style. Trichostatin A (green) and the ions stay as spheres beside the backbones and surfaces.*

| Draw as | Shows | HDAC8 (1T64, 5,706 atoms) | GroEL–GroES (1AON, 58,870 atoms) | Mitochondrial ribosome (3J9M, 158,384 atoms) |
| --- | --- | --- | --- | --- |
| Spacefill | Every atom at Illustrate’s radii (carbon 1.6 Å, sulfur and phosphorus 1.8, the rest 1.5), close to van der Waals radii: the space the molecule fills | – | – | – |
| Ball and stick | Atoms at 0.27 of their radius, bonds 0.32 Å across | 50 ms | – | – |
| Sticks | Bonds only, 0.54 Å across | 46 ms | 0.40 s | – |
| Cartoon | Helices as ribbons, strands as arrows, loops as thin tubes; DNA and RNA as a backbone with their bases as slabs | 55 ms | – | 0.62 s |
| Tube | One even tube, 2.6 Å across, through the alpha carbons | 28 ms | – | 0.50 s |
| Pipes and planks | After Chimera's style of that name: helices as straight cylinders 4.6 Å across, strands as arrows rather than flat planks | 40 ms | – | – |
| Molecular surface | Where a probe of a water molecule's radius, 1.4 Å, can't reach; one surface per chain | 0.79 s | 5.4 s | – |
| Smooth surface | A Gaussian surface that keeps the overall shape | 1.0 s | – | 13.6 s |

Times are the worker's, in headless Chrome 158 (ANGLE on Metal) on an M1 Max; the page keeps working while it builds (its timers ran at most 7 ms late while GroEL's surface was built).

- **What stays as spheres.** Under a cartoon, tube, pipes or surface, ligands, ions, water and lipids are drawn as spheres at their own size, so a drug still shows in its pocket.
- **Helices and strands** are the file's own (its HELIX and SHEET records). A file without them, such as a model or a simulation, gets them from its backbone's hydrogen bonds, and the status line says which.
- **Colours.** A cartoon takes its residues' colours. A surface takes the colour of the residue under each patch, or of the atom under it when coloured by element. Highlights, Mute the rest, the legend and picking work on all of them: hovering over a ribbon names its residue's alpha carbon.
- **Measured as drawn.** Dimensions, the crop and the drawing set measure what is drawn: HDAC8's cartoon is 104.3 Å across in the front view, against 112.3 Å for its atoms. A callout to a residue under a cartoon ends on its ribbon. The size in the view strip stays the atoms'.
- **Lines fit the size.** Look › Fit lines to the size (on by default) thins the lines where the parts are drawn too small to hold them, so a big assembly or a far zoom never fills in. Close-ups are drawn as before.

![GroEL–GroES (1AON) in sticks, with the lines fitted to the size and without](docs/line-fit.png)

*GroEL–GroES (1AON) in sticks, whole on the screen. With the lines fitted (left) the sticks keep their colour; with the line weight fixed (right) their outlines run together. Near-black pixels are 53 % of the drawing against 64 % in this picture (made at twice the screen's resolution), and 32 % against 69 % on a plain screen, where each stick is half as many pixels wide.*

### Colours

Colours come from **Goodsell's roles** (Molecule › Colours › Colours from: Roles). They are checked against what touches what in the drawing, so two parts that meet don't come out alike. Before 0.5.0, each molecule took the next of 12 hues in the order of the file, so neighbours could get close colours, and past twelve molecules the hues repeated.

**What Goodsell does, measured.** The rules come from 61 pictures of PDB-101's Molecule of the Month, every fifth issue from 5 to 310, most of them illustrated by Goodsell. Illustrate only darkens a flat colour (shadows, outlines) or blends it toward the fog colour, and neither adds saturation. So the flat colours were read as the peaks of the lit pixels' hue and saturation. Checked on the HDAC plate, this method reads (105, 127, 255) where a direct measure gave (100, 124, 252).

| Measured | Value |
| --- | --- |
| Colours on Illustrate's grid (RGB in tenths, one channel at 1.0) | 78 % of 188 colours, within a quarter of a tenth |
| Saturation of the main colours | median 0.51; 10th to 90th percentile 0.31 to 0.61 |
| Carbon | 0.80 of its molecule's saturation |
| Colours per picture (each 2 % of it or more) | median 3, at most 7 |
| Pairs of colours in one picture within 30° of hue | 121 of 263 (46 %): families of one hue |
| White or grey parts, 5 % of the picture or more | 21 of 61 pictures |
| Blue as the largest colour | 35 of 61 pictures |

**The system.**

- **Roles.**
  - The largest protein is blue, the largest colour in 35 of the 61 pictures. DNA is orange and RNA red. In his paintings Goodsell keeps yellows, oranges and reds for nucleic acids ("CellSpace: Talking about Colors", 2020), and the Illustrate paper shows DNA orange beside blue histones (Goodsell, Autin and Olson 2019).
  - Every other molecule takes a family of its own: green, red, yellow, violet, orange, magenta, then teal.
  - Copies of one molecule, coloured by chain, take tints of one family. This follows the practice the Illustrate paper describes: similar shades for subunits within an assembly, larger differences for parts with different functions (Goodsell, Autin and Olson 2019).
- **Tints on Illustrate's grid.** Every colour is RGB in tenths, as typed into Illustrate. A family has four tints, or up to six for a molecule with many copies.
  - They step in lightness, which is the difference that survives colour blindness and a grayscale print.
  - They are chosen by farthest-point search within the range measured in his pictures: OKLab lightness 0.62 to 0.95, and saturation 0.65 at most.
- **What touches.** Two parts touch when at least 20 pairs of their heavy atoms are within 4.5 Å, assembly copies included.
  - Above 250,000 spheres, the app compares one atom per residue instead (alpha carbons and phosphates within 8 Å, 3 pairs). Forced on for a check, this found all 40 of GroEL–GroES's contacts by chain and 2 more, and 178 of the 50-chain array's 179 and 3 more.
  - The parts are coloured most constrained first: the main protein, then nucleic acids, then the part with the most neighbours already coloured.
- **The rules**, in OKLab, where 0.02 is about one just-noticeable difference (CSS Color 4, gamut mapping):
  - Touching molecules are at least 0.08 apart, and touching copies of one molecule at least 0.045. In the measured pictures the two closest colours are a median 0.073 apart, and 0.03 to 0.05 at the 10th percentile, depending on how small a colour still counts. The rules sit at or just above these, because his closest pair need not touch.
  - Both are checked again with deuteranopia and protanopia simulated (Machado, Oliveira and Fernandes 2009), where 0.05 is enough.
  - Ligands are at least 0.12 from the parts they touch, because small marks need a bigger difference than large areas: about 6 CIELAB units for a 2° square, but about 11 for a 0.33° one (Stone, Szafir and Setlur 2014).
  - Grayscale (0.03 of lightness) is only a preference. Lightness alone keeps only about three colours clearly apart: Paul Tol's greyscale-safe scheme has three, plus white and black (Tol 2021). And Goodsell's own pictures often give two parts the same lightness.
- **Known ligands keep their own colours**, unless one would blend into a part it touches:
  - haem is red with a yellow iron, as in Illustrate's haemoglobin example (2hhb.inp);
  - chlorophylls are green, flavins yellow and carotenoids orange.
- **Accents.** The other ligands share an accent that stands apart from the parts they touch (green on a blue protein, as on the HDAC plate), and from the known ligands' colours. Ions take another accent.
- **Strength** stays in the range measured in his pictures, 30 to 60 %, and is 50 % by default. Carbon is drawn at 0.8 of it, and ligands and ions 25 points stronger.

**Guard rails.**

- **Choosing a colour.** A part's swatch opens its choices:
  - each family's four tints, two families to a row;
  - Auto, which lets the system choose;
  - White and Grey, which draw a part as context, as 21 of the 61 pictures have.

  A tint marked with a red dot would leave the part too close to one it touches, even after the parts not chosen by hand have moved round it. Its tip names that part and says for whom it fails: every reader, normal vision, or red–green colour-blind readers. A marked tint can still be chosen.
- **The colour check** under Colour by counts the touching pairs that are told apart, or names the worst pair. **Fix colours** lets the system choose again for the colours chosen by hand in the failing pairs. The Export panel says so too, without stopping the export.
- **Preview as.** Red–green and Gray filter the view, but not exports, to show the drawing as a reader with deuteranopia or a grayscale print sees it.
- **New highlights** take a hue that stands 0.12 from their chain's colour and the ligands'. Clicking a highlight's colour skips the hues that don't.
- **File order** gives 0.4's colours: 12 hues in the order of the file, at 60 %. Projects saved before 0.5.0 open in them, with their own hues. If their touching parts clash, the check line offers Use roles.

**In real cases**, as the app measures them (touching pairs too close, in normal vision / for colour-blind readers / in grayscale):

| Molecule, coloured by | Touching pairs | 0.4 colours | Roles, 50 % | Roles, 60 % | Roles, 30 % |
| --- | --- | --- | --- | --- | --- |
| Crambin (1CRN) | 0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 |
| HDAC8 with trichostatin A (1T64) | 0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 |
| Haemoglobin (4HHB), chain | 5 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 |
| Nucleosome (1KX5), molecule | 14 | 0/1/1 | 0/0/0 | 0/0/0 | 0/0/0 |
| GroEL–GroES (1AON), chain | 40 | 0/0/2 | 0/1/0 | 0/1/1 | 0/2/3 |
| Chromatin array of 50 chains (6HKT), molecule | 14 | 0/1/1 | 0/0/0 | 0/0/0 | 0/0/0 |
| Chromatin array of 50 chains (6HKT), chain | 179 | 15/19/22 | 3/6/18 | 2/1/11 | 3/15/11 |

Different molecules drawn in one colour went from 7 to 0 on GroEL–GroES by chain, and from 32 to 0 on the chromatin array by chain.

The ligand accent stands 0.36 from HDAC8, 0.24 from haemoglobin by chain and 0.21 from GroEL–GroES by chain, in the worse of normal and colour-blind vision. Haem's own red stands 0.10 from the chains round it for colour-blind readers. Before, the ligand colour could land on a chain's own colour: it was 0.025 from a chain on haemoglobin and on GroEL–GroES by chain.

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

### Experiment: breathe on it

Molecule › Experiment › **Breathe on it…** stirs a crystal structure with your breath. Most crystals are kept very cold while they are measured (1T64, the first sample, at −173 °C), and a drawing holds still. But the file says how widely each atom is blurred. Press **Use my breath** and breathe out at the microphone, or hold **Hold to warm** or Space: the atoms stir about their places, and come to rest again when you stop. Then the bar names the five residues drawn that are blurred most, each in a colour of its own, and **Highlight** ends it and gives each its callout, with its chain where there are several; ⌘Z takes them back. Esc, Back or **Leave** returns to the drawing as it was. Its code loads only when it is opened.

- **How far is the file's.** An atom's B-factor is 8π² times its mean square displacement along any one direction, so an atom of B 30 Å² typically strays about 0.6 Å along it. At full strength each atom strays that much, drawn to scale, with nothing exaggerated. (B-factors over 300 Å² count as 300.) The red figure is the root mean square distance of all the atoms drawn from their places: about 1.15 Å at full strength on 1T64.
- **The movement of whole molecules is added back.** Some refinement programs keep it apart from the B-factors, as TLS tensors, and the wwPDB marks such files "likely residual". 1T64 is one: its atoms' mean B is 15 Å² as filed and 35 Å² with the movement. The app adds it where an mmCIF file gives the tensors and their residues. In other marked files, PDB-format ones among them, it says that the real blur is wider.
- **Which way, and how fast, is made up.** The file doesn't say. Here long waves run through the molecule, so that neighbours move together, and a sway takes one to three seconds. Real atoms vibrate in about a trillionth of a second, and larger parts can take up to thousandths of a second. It is a picture of the file's numbers, not a simulation, and your breath sets no temperature.
- **Blur can be motion or disorder.** It adds up vibration, differences between the molecules of the crystal, and parts the crystallographers could hardly see. Compare residues within one structure, not between structures.
- **Only for crystal structures** (X-ray, neutron or powder diffraction, or electron crystallography) whose atoms have B-factors that differ, up to 250,000 atoms drawn. A prediction keeps its confidence in that column, where a high number means the opposite, and in cryo-EM models the numbers often mean little ([Wlodawer, Li and Dauter 2017](https://doi.org/10.1016/j.str.2017.07.012)).
- **The microphone** is asked for only when you press its button, and let go when you leave or switch tabs. Only its loudness is used, on your device; nothing is recorded or sent. It can't tell breath from another sound as loud.
- **With reduced motion** set on your device, nothing sways: the atoms move out and back once.
- **Who came near.** [BLUI](https://doi.org/10.1145/1294211.1294250) (Patel and Abowd 2007) let people blow at a laptop to control it.

### Experiment: feel it as water

Molecule › Experiment › **Feel it as water…** makes you a probe the size of a water molecule. The pointer pulls the probe over the drawing as if by a thread: it slows uphill, runs down by itself and settles in dips until you pull harder, so your hand can find grooves and pockets in the surface. It starts at a ligand, if one is drawn. The bar under the drawing names what you touch, and a click or tap on the drawing collects those residues (not ligands or ions, which have their own colour and legend row). Click there again to drop them. **Highlight** ends it and gives each collected residue its callout; ⌘Z takes them back. Esc, Back or **Leave** returns to the drawing as it was, and what you collected is there the next time. Nothing changes for a drawing that never uses it, and its code loads only when it is opened.

- **By mouse** the probe follows the pointer, and dragging still turns the molecule. The red thread shows how hard you pull. **By touch** one finger pulls it from anywhere on the drawing, so the finger never covers it, and Turn turns the molecule 45°. **By keyboard** the arrows pull it (a few presses to climb out of a groove), Shift and the arrows turn, Return collects.
- **The probe** is the one used to define the molecular surface: a sphere 1.4 Å in radius, the usual stand-in for a water molecule (Richards 1977). It lies on the atoms, which show as spheres meanwhile, at the radii the app gives them. It feels your side of the molecule only: it can't go under an overhang or into a closed cavity. Turn the molecule to feel pockets that face another way. A residue counts as touched when one of its atoms is within 0.35 Å of the probe's surface.
- **What the names mean.** The residues named are only those the probe touches at that one spot, usually one to three. They are not the full lining of a pocket: to list a binding site, use distances from the ligand. Where the probe settles is not a predicted water site.
- **The feeling** is an illusion of the hand made by a pointer that lags on slopes, known as pseudo-haptics ([Lécuyer, Burkhardt and Etienne 2004](https://www.researchgate.net/publication/221516086_Feeling_bumps_and_holes_without_a_haptic_interface_The_perception_of_pseudo-haptic_textures)). How strongly a slope holds is the app's choice. It is geometry only: no charges, no hydrogen bonds, no energy. [HaptiMol ISAS](https://bmcstructbiol.biomedcentral.com/articles/10.1186/1472-6807-9-69) (2009) let people feel a protein with a water-sized probe on a force-feedback device.

### Membranes, lipids and nucleic acids

- **Lipids and detergents** are a part of their own, pale yellow by default, with their own colour, switch and legend row. They are known by their Chemical Component Dictionary codes (each one checked against the dictionary): phospholipids, sphingosine, sterols, fatty acids, monoolein, glycolipids, archaeal lipids and the alkanes built where only a tail is seen, and the detergents used to purify membrane proteins. A drug a structure was solved with stays a ligand.
- **OPM files.** [Orientations of Proteins in Membranes](https://opm.phar.umich.edu/) places a protein in the membrane and marks the hydrocarbon core's two faces with dummy atoms (DUM): N on the inner side, O on the outer. The app draws no dummy atoms; it turns the views so the membrane is level with its outer side up, and draws the faces. The thickness drawn is the file's: OPM's file of 1C3W marks 30.0 Å, while its entry page now gives 31.8 Å.
- **Simulation files.** A bilayer is found from its lipids' phosphates (one per lipid; PO4 beads in Martini), at any tilt: the lipids' own direction gives the membrane's normal, and two flat sheets must each hold a quarter of the lipids or more. The planes are then the phosphate sheets, without sides, since a simulation box has no inside.
- **Membrane planes** (Sheet › On the drawing) are drawn as phantom lines: type 05 of [ISO 128-2](https://standards.iteh.ai/catalog/standards/iso/ed38e2d0-844f-4eb5-97a9-8770b7a9acd6/iso-128-2-2022), long-dashed double-dotted (long dashes 24 line widths and gaps 3, after ISO 128-2; the dots are drawn one line width long), which ISO 128-24 gives for outlines of adjacent parts. They are labelled OUTSIDE and INSIDE when the file says which is which. Their distance is dimensioned left of the molecule. They are drawn when the membrane is level in the view (within 8°), as in Front and Side; seen at a slant a plane is not a line. They are on their own Membrane layer in SVG exports.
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
| Project (`.molecule.json`) | The molecule (by sample, PDB ID, or the file itself), every look, sheet and export setting, and the view, with the stage size it was framed at. Old project files open with today's defaults for anything new. Bad values are dropped, and a file that can't be opened says why. |

### Styles (Look)

| Style | Lines | Shadows |
| --- | --- | --- |
| Technical drawing | Technical-drawing lines: outline heaviest, then the lines between chains, then folds and steps in depth inside | Goodsell's cone shadows |
| Molecule of the Month | Illustrate's contour, subunit and residue outlines, as on PDB-101 | Cone shadows |
| Black and white | Black ink alone on white: outlines round every atom and no colour, after Goodsell and Olson 1992 (without their hatched shading). Highlighted residues keep their colours, and parts too thin to outline (sticks drawn small) turn to ink | None |
| Flat silhouette | Colour and one outline round the molecule, for icons and small sizes | None |
| Deep shadows and fog | Technical-drawing lines | Darker, longer shadows, and atoms that fade toward the back, for big complexes |

## Controls

| Tab | Section | Controls |
| --- | --- | --- |
| Molecule | Molecule | Samples, PDB ID and Fetch, Open a file |
| | Draw as | Atoms: Spacefill, Ball and stick, Sticks. Backbone: Cartoon, Tube, Pipes. Surface: Molecular, Smooth |
| | Parts | A row per molecule (or per chain): show, colour (its tint's name under it, a red dot if it is too close to a part it touches), name. Ligands, lipids or detergents, ions, water and hydrogens; Bilayer cutaway, for a protein in a simulated bilayer |
| | Colours | Colours from: Roles or File order. Colour by: molecule, chain, one colour or element; the one colour. The colour check and Fix colours (or Use roles); reset colours; Preview as: As drawn, Red–green, Gray |
| | Biological assembly | The atoms as written, or an assembly the file defines, named as the file names it ("complete icosahedral assembly · 60 copies", "monomeric · chain B") |
| | Highlights | Pick on the drawing; chain, residue number and Add. Per residue: colour, callout text, Callout, Face, remove. Callouts: Note, Balloon or Label; Mute the rest |
| | Experiment | Feel it as water: Turn, Highlight, Leave. Breathe on it: Use my breath, Hold to warm, Highlight, Leave. Take back |
| Look | Style | Technical drawing, Molecule of the Month, Black and white, Flat silhouette, Deep shadows and fog (marked "edited" once changed: click it again, or Reset under the list, to go back to its own settings; the colours and the way of drawing stay) |
| | Lines | Drawing model: emphasise (every atom, each residue, each chain), line weight, fit lines to the size, outline ×, chain lines ×, folds. Illustrate model: line weight, contour, chain and outline, fit lines to the size |
| | Shadows | On or off, darkest, reach |
| | Colour | Fill (colour, or white for ink alone), strength (30 to 60 % with Roles), carbon, fade toward the back, ink colour, background colour |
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
| ⌘Z | Take back the residues highlighted by an experiment |
| ? | Help |

## How it works

- **Reading files.** A Web Worker reads PDB and mmCIF files (gzipped or not) into flat typed arrays. It keeps the first model, and keeps one alternate location of each residue. Residues are counted by chain, number, insertion code and name. Each atom is sorted into protein, nucleic acid, ligand, ion, water or lipid; modified residues such as phosphoserine count as part of their chain. A membrane comes from OPM's dummy atoms or from a bilayer of lipids (above). Biological assemblies are built from the file's operators. A file without molecule names (no COMPND records, as OPM, simulations and structure predictions write them) counts chains with the same sequence as copies of one molecule, as an mmCIF entity would, and names each molecule for what it is ("Protein, chains A–C").
- **Drawing.** three.js draws every atom as a sphere impostor into a float G-buffer (depth, atom, normal), at twice the screen's resolution or more. Then three passes:
  - **Shadows.** Goodsell's cone shadows are sampled over the 316-point grid Illustrate uses.
  - **Lines.**
    - The drawing model inks steps in depth and folds in facing, grouped by atom, residue or chain.
    - The lines between chains are drawn wider.
    - A jump-flood pass gives the round-cornered outside outline, the heaviest line, after Kulkarni's variable line weights.
    - The Illustrate model reimplements its contour, subunit and residue outlines.
  - **Compose.** Flat colour, shadow and depth fade, then ink. The result is averaged down by area.
- **Other ways of drawing.** A second worker builds them from the atoms, and sends back triangle meshes without copying. Each vertex carries the atom it stands for, written into the same G-buffer as the spheres, so shadows, lines, colours, highlights, picking and exports treat a piece of ribbon or surface as that atom.
  - **Bonds** are found by distance: two atoms of one copy closer than their covalent radii (Cordero et al. 2008) and 0.45 Å. Ions and water are never bonded. Each bond is two half rods, each its own atom's colour.
  - **Secondary structure** comes from the file's HELIX and SHEET records (mmCIF `struct_conf` and `struct_sheet_range`). A file without them gets it from its backbone's hydrogen bonds, after DSSP (Kabsch and Sander 1983): α helices from two turns of i → i + 4 in a row, π helices (i → i + 5) and 3₁₀ helices (i → i + 3, where nothing else is), all drawn as helices, and strands from ladders of bridges, with a one-residue gap kept in the strand. As in DSSP, a proline's N has no H, so it donates no hydrogen bond (its C=O still accepts one), and each N–H keeps its two best. The wwPDB adds the records to most protein entries, computed with PROMOTIF or given by the authors; a short peptide whose strands pair only with symmetry copies can have none, and is drawn as coil; against the records of six entries this rule agrees on 80 to 92 % of residues (older entries carry their authors' helices).
  - **Cartoons** run a Catmull–Rom spline through the alpha carbons (phosphates for DNA and RNA), with strands smoothed to take out their pleat. The ribbon's width follows each residue's C=O, as ribbons follow the peptide planes (Carson and Bugg 1986, after Richardson's 1981 drawings). Each residue has its own run of the ribbon, so colours change crisply between residues. Helices are 3 Å wide, strands 3.2 Å with a 5 Å arrowhead, loops a 0.9 Å tube; a nucleotide's base is a slab through its ring atoms.
  - **Pipes** put each helix of four or more residues on a straight cylinder 4.6 Å across, along the line through the tips of its alpha carbons' bisectors (after Kahn 1989).
  - **The molecular surface** is the solvent-excluded surface for a probe of a water molecule's radius, 1.4 Å (Richards 1977), made on a grid in EDTSurf's way (Xu and Zhang 2009): the atoms grown by the probe, then a Euclidean distance transform, here Felzenszwalb and Huttenlocher's (2012), to find where the probe's surface lies. **The smooth surface** is a Gaussian blobby surface (Blinn 1982). Both are meshed by surface nets and smoothed by Taubin's λ|μ filter, with normals from the field. Each chain (each copy, in an assembly) gets its own surface, so lines fall where chains meet, and each patch takes its residue's colour. In an assembly a chain's surface is built once and moved onto its other copies, by the least-squares fit of their atoms to the first copy's, used only when every atom lands within 0.01 Å; 2MS2's capsid builds 3 surfaces rather than 180.
- **Line weights at scale.** Lines are set in screen pixels, but a molecule can be drawn at any size. A line may be at most 0.12 of the thinnest part's width on the image (an atom, a ribbon's loop, a stick: 0.54 Å for sticks), and the outline and chain lines 0.3. Past that they thin; inside lines under half a pixel fade instead, and the outline keeps a pixel of the screen so the drawing keeps its edge. Look › Fit lines to the size turns this off. The rule was picked from two wedges of crambin, haemoglobin, the nucleosome and GroEL in every way of drawing, and keeps close-ups as they were. Illustrate's line kernel (Molecule of the Month, Black and white, Flat silhouette) looks two steps each way where the drawing's looks one, so its lines thin twice as soon: GroEL–GroES in Black and white spacefill at 1.9 px per Å is 58 % ink with the weights as set and 37 % fitted. On a white fill, parts whose inside lines fade take the ink instead, in step, so sticks drawn small are ink lines rather than white ghosts.
- **One plan for screen and file.** One function plans the export: its frame on the stage, its pixel size, and the size of a sheet unit on screen and in the file. The overlay (dimensions, scale bar, legend, view titles, title block) is one list of items, with the legend's rows as the plan fits them to the frame. The stage draws it as SVG; the export paints it on a canvas for PNG and TIFF, or writes it as SVG. The stage shows the export truly, lettering size included.
- **Callouts.** For each highlighted residue the app turns its atoms into the view and takes the nearest one whose front is not under another atom's sphere at that point (checking the nearest 12). The leader's end, the residue's top for a label, and the side for its note come from there; the notes are then spaced a line apart within the molecule's height. On the 60-copy virus shell (94,620 spheres) five callouts take 6 ms.
- **Exports.** Exports are rendered in tiles with a margin as wide as the shadows reach, supersampled 2×. While a picture is being made, the engine holds any change from the screen (a drag, a new look, a new molecule) until it is done, so every tile shows the same drawing.

**An honest note on its limits.** This is a reimplementation of Illustrate's method, not Illustrate's code. On the HDAC8 picture the share of outline pixels was 5.0 % here against 5.5 % in the reference. The default shadow and outline settings, and the 0.4 colours, were measured on one picture in Goodsell's style: the HDAC plate of PDB-101 Molecule of the Month 285, written and illustrated by Damanski, Munguía Salazar, Shah and Snape, with Goodsell and Burley as co-authors (2023). The roles system was measured on 61 Molecule of the Month pictures (see Colours), but it is a rule, and Goodsell picks colours by hand for each picture, for what the picture is about. Illustrate's example input uses other values too (darker shadows, for one: 0.2 against 0.5 here, though its notes call 0.7 typical). So treat the presets and the colours as a start.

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
- **Names.** Ligand names come from the file and are used in the legend when they are short; ions are named by their element, so a legend doesn't show the charge (FE and FE2 both read Fe): give the oxidation state yourself where it matters. A lone metal or halide atom is an ion whatever its code (CU1 is copper(I), IOD iodide). In a figure for a paper, check the legend against the paper: 1T64's sodium sites are monovalent-cation sites: potassium at one activates HDAC8, and at the other, nearer the active site, inhibits it ([Gantt et al. 2010](https://pmc.ncbi.nlm.nih.gov/articles/PMC2825397/)), so label them as modelled.
- **Narrow sheets.** On a one-column sheet the title block leaves out the date, then the view, then the PDB ID, rather than run off the sheet's edge; the molecule's name, the scale and the credit always stay. A dimension's label that is longer than its line (the 2.3 nm across a DNA duplex) moves along it to stay on the sheet. In a fixed-size frame the molecule is fitted above or beside a legend that would cover it, whichever draws it larger; press Fit after turning the legend on. A legend wider than its frame counts its chains instead of listing them ("Histone H4, 12 chains", not "chains B, F, b, f, …"), in every row at once so it reads as one table. A name still too long is cut at a word with an ellipsis, and the Sheet tab says how to show it whole. In mm or in, the legend fits the paper. In px, the lettering follows the drawing on screen, so the legend fits the frame as the stage shows it, and a narrow window or a phone may shorten it.
- **Callouts.**
  - A residue counts as hidden when the middle of each of its nearest atoms is covered; an atom covered only at its edge counts as seen.
  - Leaders are not routed round each other: many callouts to residues close together can fan out from nearly one point, and leaders to the right-hand column cross the height dimension. ISO 128-22 asks that leaders not cross other leaders or dimension values, so check a crowded figure, or turn the dimensions off.
  - In an assembly every copy of a residue is coloured, but each highlight has one callout, to the nearest copy in view.
  - Callouts are drawn on single views only.
- **Membranes.**
  - Entries fetched by PDB ID carry no membrane: the PDB doesn't record one. Open the entry's file from OPM to draw its planes.
  - OUTSIDE and INSIDE are OPM's two sides, not always the cell's: on a bacterial outer membrane INSIDE is the periplasm, and in an organelle it is the matrix or lumen.
  - The lipid list is a short one: a lipid or detergent whose code isn't on it is drawn as a ligand, in the ligand colour.
  - A bilayer is found only when it is flat, as in a simulation box; a curved membrane, a vesicle or a detergent micelle is not one. The few lipids bound in a crystal structure are drawn, but make no membrane and no cutaway.
  - The planes are drawn only where the membrane is level in the view: not in the Top and Axonometric views, and not in a biological assembly, whose copies turn by their own operators.
  - AMBER's Lipid21 writes a lipid as a head residue between two tail residues, so the cutaway takes each piece by its own middle, and a head can stay while its tails go.
  - Coarse-grained beads are all drawn at a regular Martini bead's size. Martini 3's small and tiny beads (0.41 and 0.34 nm, in rings and cholesterol) are smaller, so those parts look too big; a PDB file doesn't say which bead is which.
  - Lipid names in the legend are the file's own: MemProtMD's atomistic files cut DPPC to DPP.
- **Ways of drawing.**
  - Surfaces take longest: GroEL–GroES's molecular surface (1AON, 14 + 7 chains) is 2.7 million triangles built in 5.7 s, while the page keeps working. Each chain's grid is kept within a budget that shrinks as chains are added (6 million points for one chain, 1.5 million each for GroEL's 21), so a big assembly's grid is coarser and its smallest pockets softer. Copies cost little: 2MS2's 60-copy capsid, 180 proteins and 16 million triangles, builds its molecular surface in 0.9 s (32 s before 0.5.2).
  - A surface's colours follow its triangles, so the line between two residues' colours is a little jagged close up.
  - Surface nets join two sheets of surface that pass through one grid cell at a point, so a few edges (about 1 in 2,000 on crambin) belong to four triangles. The surface is still closed and draws the same; only a mesh exported for another program would notice, and the app exports no meshes.
  - Sticks of a big assembly are dense even with fitted lines: they suit a site, a ligand or a small molecule better.
  - On a white fill (Black and white), the Molecule tab's colours show only on highlighted residues, and a cartoon or sticks drawn small are a tone of ink, not white.
  - Dimensions measure what is drawn, so a cartoon is narrower than its atoms (HDAC8's front view: 104.3 Å against 112.3 Å). The size in the view strip stays the atoms'.
  - Worked-out secondary structure (for files without HELIX and SHEET records) is a cut-down DSSP: it keeps only one-residue gaps in strands (DSSP joins bigger bulges), so it can differ from DSSP by a residue or two at the ends of helices and strands. Coarse-grained models have no backbone hydrogen bonds to find, so a Martini model is drawn as coil unless its file records its helices.
  - Only bonds by distance are drawn: no double bonds, and no bonds the file lists in CONECT records that are longer than covalent (to a metal, say).
- **Colours.**
  - On a complex of many chains coloured by chain, a few touching pairs can stay too close: 7 of the chromatin array's 179, mostly for colour-blind readers. The families run out of tints far enough apart. Colour by molecule (0 of 14), or draw some parts in white or grey as context.
  - The rules judge flat colour. Shadows, the depth fade and the ink lines add their own differences, which the check does not count.
  - Colour blindness is simulated at full strength (dichromacy). The milder, more common forms usually see more difference than the check assumes.
  - The known ligands are a short list (haem, chlorophylls, flavins, carotenoids), by their Chemical Component Dictionary codes. Other coloured cofactors take the accent.
  - The preview's grayscale is luminance (Rec. 709 weights, on linear light); the check uses OKLab lightness. For greys the two agree exactly, as OKLab lightness is the cube root of luminance. For strong colours they can differ a little, so two parts close in lightness may swap order between the preview and the check.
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
| `src/molecule/` | Reading PDB and mmCIF, the structure and what kind each atom is, membranes (from OPM's dummy atoms or a bilayer's lipids), appearance (colours, radii, the draw list, the cutaway), highlighted residues, principal axes, the backbone and its secondary structure, representations (cartoons, tubes, pipes, bonds) and surfaces |
| `src/illustrate/` | Recipes: the look's settings and the style presets |
| `src/render/` | The WebGL engine and its shaders, and the line weights at each scale |
| `src/lib/` | File formats (PNG, TIFF, SVG, project), units, marks, membrane planes, callouts, the sheet plan and overlay, the drawing set, export uses |
| `src/worker/` | The file-reading worker, the worker that builds representations, and their messages |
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
