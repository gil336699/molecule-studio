# Changelog

## 0.7.0 2027-01-01

New, as an experiment:

- **Breathe on it** (Molecule › Experiment, at the end of the tab). A crystal is drawn still, but its file says how widely each atom is blurred. Breathe out at the microphone, or hold a button, and the atoms stir that far, to scale, then come to rest. The five residues blurred most are named and coloured, and Highlight gives them callouts. ⌘Z takes them back. Your browser asks before the microphone is used; only its loudness is read, on your device. For crystal structures only, and it says why for other files.

Fixed:

- **The export stays the same when the window changes.** Before, a slide, an abstract or a drawing sheet kept the molecule's size on screen while its frame changed with the window, so a smaller window exported the molecule about 70 % larger and cut off, and a project opened on a phone over three times too large. Now the frame holds the same picture in any window, on a turned phone, and on any screen where the project is opened. Projects saved from now on remember the size they were framed at; older ones open as before, and a cropped one that would run off the stage is fitted.
- **The frame stays on the stage.** A cropped frame ran off it in a smaller window, and when lipids or water were shown again.
- **Long messages can be read whole.** Messages over two lines were cut, such as what the app found in a membrane file. They now get more lines where there is room, show the rest when you point at them, and stay longer.
- **Reset colours** also resets the colours of ligands, ions and lipids. Before, a ligand's or ion's colour chosen in File order couldn't be reset.
- **Names keep their capitals:** GroEL, GroES, ATPase, GTPase, NADH, NADPH, tRNA and other RNAs. Files that write names all in capitals gave "Groel" and "atpase".
- A chain without an ID is shown as "–" in the Parts list and the legend, where it was blank.

## 0.6.0 2026-12-30

New, as an experiment:

- **Feel it as water** (Molecule › Experiment, at the end of the tab). You become a probe the size of a water molecule and move over the drawing by hand. It slows uphill and settles in dips until you pull harder, so you feel the shape. By mouse, touch or arrow keys. The bar names what you touch; click or tap to collect the residues, and Highlight gives them callouts. ⌘Z takes them back. Esc returns to the drawing as it was.

Fixed:

- **You can type any size and resolution.** Before, the Resolution box put the old number back at the first key, so 300 dpi could only be reached with the arrows, and clearing Width before typing 120 gave 8120.
- **A slow download no longer replaces newer work.** Before, if you opened another molecule while one was still downloading, the slow one replaced it when it arrived. And changes made while waiting were lost without a question. Now the molecule chosen last stays, and the app asks before it replaces changes.
- **A failed open keeps the unsaved mark.** Before, choosing “Discard and open” for an entry that couldn’t be opened kept your drawing but marked it as saved, so the page could be closed without a warning.
- **Back closes Help and other dialogs.** Before, it left the app.
- **Lists in Safari** are as tall as the other controls (22 to 25 px before, 44 px now on touch screens) and drawn in the sheet’s style.
- **On touch screens every button is at least 44 px wide** (?, Fit, Add, Å, in and px were 33 to 42), and text boxes use 16 px type, so an iPhone doesn’t zoom the page when you tap one.
- **Colour chips end at their ring,** as in the legend. Before, the colour spilled past it.
- **An Export button that can’t be used is readable** (dark grey on black before).
- **A gzipped file cut short says so.** Before, it read “Failed to fetch”.
- On touch screens a highlight’s colour chip no longer covers the first letter of its name.
- Help lists picking residues and Esc, and the PDB ID box’s example is no longer in capitals.

## 0.5.3 2026-12-28

- The app opens in browsers that block its storage, for example with “block all cookies” on. Before, the page stayed blank. The app works as usual there, but it can’t remember that you closed the quick start, so that shows on each visit.

## 0.5.2 2026-12-09

- **Surfaces of big assemblies build about 30 times faster.** Before, every copy of a chain had its surface built anew, so the molecular surface of 2MS2's 60-copy capsid (180 proteins) took 32 s in the browser, and its smooth surface 27 s. Now each chain's surface is built once and moved onto its other copies, and each takes 0.9 s. A copy is moved only when every one of its atoms lands within 0.01 Å of where the move puts it; any other copy is still built on its own. A molecule with no copies, such as GroEL–GroES, builds as before.
- **Every copy of a chain is drawn alike.** Before, a copy turned at an angle to the grid got a slightly coarser one (0.55 Å rather than 0.50 on 1A34's shell), so its surface was a little softer than its neighbours'. Now all copies share one surface, which takes up to 7 % more triangles (1A34) and leaves the area the same to within 0.2 %.

## 0.5.1 2026-12-09

- **Files without molecule names read right.** OPM, simulation and prediction files often name no molecules. Before, each chain was named "Chain A", so the legend read "Chain A, chain A", and the three copies of bacteriorhodopsin in OPM's 1C3W took three colour families, as if they were three different proteins. Now chains with the same sequence count as copies of one molecule, named for what it is: "Protein, chains A–C", in tints of one blue.
- **The assembly menu names each assembly** as the file does: "complete icosahedral assembly · 60 copies", "icosahedral pentamer · 5 copies", or for one copy its size and chains, "monomeric · chain B". Before, it read "Assembly 2" with nothing else, and 1T64's two assemblies looked alike.
- **A new assembly fits the view.** Before, choosing 2MS2's 60-copy capsid kept the old camera, and the drawing filled the stage with atoms until you pressed Fit. Now it is fitted at once, at the same turn (6.3 to 1.8 px/Å). Hiding a chain or changing a colour still leaves the view where you put it.
- **A PDB ID from the file name.** A file that names no entry (OPM writes XXXX) takes its ID from a name that starts with one: `1c3w-opm.pdb` is 1C3W, where before it read 1C3W-OPM. Any other name is kept as written and labelled File, not PDB ID.
- **A file cut short says so.** An mmCIF file that ends partway through an atom, as an interrupted download does, opened without a word and without its later chains. Now the status warns it may be cut short.
- **Colour by element names every element.** Before, the legend named only carbon, nitrogen, oxygen, sulfur and phosphorus, and every other element, 1T64's zinc and calcium included, was an unnamed grey. Now it adds "Other elements Ca, Na, Zn" for the atoms drawn, and Hydrogen when hydrogens are shown.
- **One-atom ions are ions whatever their code.** Copper(I) (CU1), cobalt(III) (3CO) and iodide (IOD) were drawn and listed as ligands. Now they are ions.
- **A full-size link on touch screens.** The title block's PDB ID link is 44 px tall on touch screens (it was 30 px), and the row keeps its height.
- **Corrections from a structural-biology fact-check** (65 claims checked):
  - The assembly tip no longer says a crystal file holds its asymmetric unit: for a virus it is only the unique part of the shell.
  - The wwPDB gives most protein entries their helices and strands, not every one.
  - Proline donates no hydrogen bond, but its C=O still accepts one.
  - INSIDE and OUTSIDE are OPM's sides, not always the cell's: on a bacterial outer membrane INSIDE is the periplasm.
  - Pipes and planks is credited to Chimera, and draws arrows rather than its flat planks.
  - The lipid list is noted as a short one.
  - Ions don't show their charge.
  - The Fetch tip gives the extended form of PDB IDs (pdb_00001t64).
- **A demo** of the app at its real speed is at the top of the README.

## 0.5.0 2026-12-09

- **Colours from Goodsell's roles, kept apart where parts touch** (Molecule › Colours › Colours from: Roles). Before, each molecule took the next of 12 hues in the order of the file. Neighbours could get close colours, and past twelve molecules the hues repeated: on a 50-chain chromatin array coloured by chain, 32 pairs of different molecules were drawn in one colour, and 15 touching pairs were too close to tell apart. Now:
  - The largest protein is blue, DNA orange and RNA red. Other molecules each take a family of their own, and copies of one molecule take tints of one family, as in Goodsell's pictures. The rules come from 61 Molecule of the Month pictures (see the README).
  - The app finds which parts touch in the drawing, assembly copies included, and colours them so touching parts stay apart. It checks again as red–green colour-blind readers see them. On the chromatin array by chain, touching pairs too close went from 15 to 3 (19 to 6 for colour-blind readers), and different molecules in one colour from 32 to 0.
  - Haem is drawn red with a yellow iron, chlorophylls green, flavins yellow and carotenoids orange. Other ligands take an accent that stands apart from the parts they touch: before, the ligand colour could land on a chain's own (0.025 apart in OKLab on haemoglobin by chain; now 0.24 for the accent and 0.10 for haem, for colour-blind readers).
  - Strength stays in the range measured in his pictures, 30 to 60 %, and is 50 % by default (before, 60 %).
- **Choosing a colour by hand** offers each family's tints, Auto, and White or Grey for context. A tint that would leave the part too close to one it touches has a red dot, and its tip says which part and for whom. You can still choose it. A part's tint is named under it ("Blue 2").
- **A colour check** under Colour by says whether every touching pair is told apart, or names the worst. Fix colours lets the system choose again round your choices. Export says so too, without stopping the export.
- **Preview as Red–green or Gray** shows the drawing as a reader with deuteranopia, or a grayscale print, would see it. Only the screen changes, not the exports.
- **Highlights stand out from what they sit on.** A new highlight takes a hue away from its chain's colour and the ligands'. Clicking its colour skips the hues too close to them.
- **Old projects keep their colours.** Projects saved before 0.5.0 open with Colours from: File order, the 12 hues of 0.4, with their hand-picked hues. If their touching parts clash, the check offers Use roles.
- **Legends stay inside their frame.** Before, a legend coloured by chain listed every chain, and on a one-column sheet it ran past the frame's edge: on a 50-chain chromatin array at 85 mm it ran 18 mm past the right edge. Now a legend too wide for its frame counts the chains instead ("Histone H4, 12 chains"), in every row at once. A name still too long is cut at a word with an ellipsis, and the Sheet tab says how to show it whole. Wide sheets keep the full lists. This holds for crops, fixed frames and drawing sets, on the stage and in every file.
- **Fixes.**
  - In a legend coloured by chain, each strand of a DNA duplex was named by its chain twice ("DNA, chain I, chain I"). Now once.
  - Larger lettering or a narrower width could grow a crop past the edge of the stage until you pressed Fit. It now refits itself, as it already did for a longer legend.
  - A shortened name could keep a comma before its ellipsis ("Histone H4,…"). Now "Histone H4…".

## 0.4.1 2026-12-08

- **Sheets fit a journal column.** On a one-column (85 mm) sheet the title block leaves out the date, then the view, then the PDB ID, rather than run off the edge: before, its last cell ran up to 8 mm past the sheet on every molecule. The molecule's name, the scale and the Goodsell credit always stay.
- **Long thin molecules keep their dimensions on the sheet.** A label longer than its dimension line (the 2.3 nm across a 105 nm DNA duplex) moves along the line to stay on the sheet; before, it ran off the edge.
- **A long legend no longer covers the molecule** in a fixed-size frame: the molecule is fitted above or beside the legend, whichever draws it larger. Before, a 16-row legend hid the left 22 nm of a 105 nm DNA. Frames where they miss each other are unchanged.
- **Reset an edited style.** Once you change a style, a Reset button under the list (and the style's own tip) says how to go back to its settings; clicking the style again still does the same. The colours and the way of drawing stay.
- **Bigger targets.** The parts' check boxes and colour chips, the hue chips, the small buttons (Add, Face, Remove, Reset) and the RCSB link are 28 px, as everything else is. The chips look the same.
- **Corrections from a fact-check.** Spacefill is drawn at Illustrate's radii, close to van der Waals radii, not at van der Waals radii. Kulkarni's 2.5 times outline is no longer said to be 0.35 mm against 0.18 mm (that is about 2). 1T64's two cation sites: potassium activates HDAC8 at one and inhibits it at the other (Gantt et al. 2010). The phantom line's dots are the app's choice, not ISO 128's. The HDAC plate is credited as written and illustrated by its four student authors, with Goodsell and Burley as co-authors, and only its illustrations are CC BY 4.0. The README notes OPM's entry gives bacteriorhodopsin's core as 31.8 Å, where its file marks 30.0 Å.

## 0.4.0 2026-12-08

- **Eight ways to draw a molecule** (Molecule › Draw as), each in the same flat colours, cone shadows and technical-drawing lines. Before, every atom was a sphere.
  - **Atoms:** Spacefill (as before), Ball and stick, and Sticks.
  - **Backbone:** Cartoon (helices as ribbons, strands as arrows, loops as thin tubes; DNA and RNA as a backbone with their bases as slabs), Tube (one even tube through the alpha carbons), and Pipes and planks (each helix a straight cylinder).
  - **Surface:** Molecular (where a 1.4 Å water probe can't reach, one surface per chain) and Smooth (a soft surface that keeps the overall shape, for big assemblies drawn small).
  - Ligands, ions and lipids stay as spheres beside a cartoon or surface, so a drug still shows in its pocket.
  - Colours, highlights, Mute the rest, picking, callouts, the legend, every export and the drawing set work with all of them. Hovering over a ribbon names its residue. A surface is coloured residue by residue, or atom by atom when coloured by element.
  - They are built off the page in a worker, so the page keeps working: HDAC8's cartoon takes 55 ms and its molecular surface 0.8 s, GroEL–GroES's molecular surface 5.4 s, and the mitochondrial ribosome's cartoon 0.6 s. Choosing another while one is building starts the new one.
- **Helices and strands as the file records them** (HELIX and SHEET, or mmCIF struct_conf and struct_sheet_range). A file without them, such as a model or a simulation, gets them worked out from its hydrogen bonds as DSSP does, π and 3₁₀ helices drawn as helices. The status line says which.
- **Lines fit the size** (Look › Lines › Fit lines to the size, on by default). Before, the lines kept their width however small the parts were drawn, so a big assembly in a figure, or in sticks, went nearly black: GroEL in sticks was 90 % ink, and in Black and white 58 %. Now lines thin where the parts are too small to hold them, and fade below half a pixel, while the outline round the whole keeps at least a pixel: Black and white GroEL is 37 % ink. Close-ups are drawn as before. Old projects open with it on.
- **Black and white is black and white** (Look › Colour › Fill: Colour or White). The style now draws black ink alone on white, as its name says; before, it kept the molecule's colours under its ink. Highlighted residues keep their colours, so a site stands out as a spot colour, and the legend keys only them. Parts too thin to outline, such as sticks or a cartoon drawn small, turn to ink as a pen would draw them. Any style can have a white fill, and old Black and white projects open on white.
- **Dimensions, the crop and callouts follow what is drawn**: a cartoon is measured by its ribbon (HDAC8's front view: 104.3 Å across, against 112.3 Å for its atoms), and a callout to a residue under a cartoon ends on its ribbon, not on a side chain that isn't drawn.

## 0.3.0 2026-12-08

- **Membrane proteins, drawn in their membrane.**
  - **Lipids and detergents are their own part**, pale yellow by default, with their own colour, switch and legend row ("Lipids LI1, SQU", "Detergents BNG"). Before, they were ligands, coloured like the drug a structure was solved with.
  - **OPM files mark the membrane.** A file from Orientations of Proteins in Membranes opens with the membrane level and its outer side up. The membrane's two faces are drawn as phantom lines labelled OUTSIDE and INSIDE, with the core's thickness dimensioned (30.0 Å in OPM's file of bacteriorhodopsin, 1C3W). OPM's dummy atoms are no longer drawn as atoms.
  - **Simulation files find their bilayer** from the lipids' phosphates, at any tilt, and turn it level: "The lipids form a bilayer, 39.8 Å between its phosphate sheets."
  - **Bilayer cutaway.** A protein in a simulated bilayer opens with the lipids in front of its middle cut away, as in a cutaway drawing, so the protein shows in its membrane. The cut turns with the view as you drag. Molecule › Bilayer cutaway turns it off.
  - **Membrane planes** (Sheet › On the drawing) turns the planes off. They are drawn when the membrane is level, as in the Front and Side views and the drawing set, and are on their own layer in SVG exports.
- **Simulation files read as they were written.**
  - Four-letter residue names (POPC, DPPC, CHL1) are read whole, and a blank chain takes its segment ID or a name for what it holds ("Protein").
  - Water, ions and lipids as CHARMM, Martini and AMBER name them (TIP3, W, SOD, CLA, POPC, PA/PC/OL) are sorted correctly. On HETATM records the dictionary's meanings stand (CLA is chlorophyll a there), and a residue with an amino acid's backbone or a nucleotide's sugar keeps its chain whatever its name.
  - The ions in a simulation's water start hidden with the water, and the status says how many.
  - **Coarse-grained models** (Martini) are drawn as beads 2.35 Å in radius, and the status says so.
  - GROMACS's made-up titles ("GROningen MAchine for Chemical Simulation") and trjconv's time stamps are left out of the title block.
- **DNA and RNA.** Modified nucleotides are judged by their sugar, so they stay in their strand. Strands named by their sequence are called DNA or RNA, and two strands of the same name are told apart by their chains ("DNA, chain I").
- PDB titles' resolutions read in ångström: "at 1.55 Å resolution", not "at 1.55 a resolution".
- "Skipped 1 atom line", not "1 atom lines".

## 0.2.0 2026-12-08

- **Point out residues.** Molecule › Highlights draws chosen residues in a strong colour of their own.
  - Click them on the drawing (**Pick on the drawing**; click again to drop one, Esc stops), or choose a chain and type the residue number.
  - The numbers are the file's own. When a number isn't in the file, the Add button says so, and that the file's numbering can differ from UniProt's.
  - **Mute the rest** pales every other atom, in the legend too, so the residues stand out.
- **Callouts name them**, after technical drawing practice:
  - **Note** (the default): a leader from a dot on the residue, at a slant, to a shoulder and the name beside the molecule.
  - **Balloon:** a numbered circle beside the molecule, with the numbers in the legend.
  - **Label:** the name over the residue, with a white halo.
  - Give a callout its own text, such as "catalytic Tyr306". Crops keep room for the notes, and fixed frames fit the molecule beside them.
  - A leader to a residue covered by others is dashed: the app's own sign, borrowed from hidden edges.
  - Callouts are on their own layer in SVG exports.
- **Face a residue.** Face turns the molecule so the residue faces you, and the view is named after it ("Facing catalytic Tyr306").
- **The drawing set names highlighted residues in its legend**, since it draws no callouts.
  - A legend too long for the top-right view now moves to a band under the four views. Before, a long legend shrank all four views to fit beside it.
  - The Sheet tab says when the legend leaves the views small.
- **Crops refit when they outgrow the stage**, after highlights or legend rows are added.
- Residues are named as scientists write them: "Tyr306", "dA5" for DNA, and modified residues as the file writes them ("SEP3").
- **Shortcuts work after ticking a box.** Before, keys such as 1 to 5 did nothing until you clicked away from a checkbox.
- Projects save the highlights, their callouts and the muting.

## 0.1.0 2026-12-08

The first release.

- **Draw any molecule from the Protein Data Bank as a technical illustration.**
  - Open a sample, fetch an entry by its PDB ID, or open or drop a PDB or mmCIF file, gzipped or not.
  - Goodsell's flat colours and cone shadows, with technical-drawing lines: the outline heaviest, then the lines between chains, then folds and steps in depth.
  - Choose whether the lines emphasise every atom, each residue or each chain.
  - Modified residues stay with their chain and free ones are ligands, read from the file's molecule types or, in PDB files, from the bonds.
- **Five styles:** Technical drawing, Molecule of the Month (Illustrate's outlines, as on PDB-101), Black and white, Flat silhouette, and Deep shadows and fog. Every setting can be changed after.
- **Views and the drawing set:**
  - Front, side, top and axonometric views along the molecule's own axes, and a view that turns the ligand to face you.
  - A drawing set puts all four on one sheet in third-angle projection, at one scale.
- **Marks:** redline dimensions, a block scale bar, a legend of each colour (ligands by the names the file gives, such as "Trichostatin A (TSN)"), and a title block with the molecule, PDB ID, view, scale and date.
- **Export for what you're making.** Choose the use and the stage frames exactly what the file will hold, lettering size included:
  - **Paper figure:** cropped to a column width (85, 120 or 180 mm) as a 600 dpi TIFF with 7 pt lettering.
  - **Abstract or slide:** Elsevier's (1328 × 531 px) and Cell Press's (1200 × 1200 px) graphical abstracts, or a 16:9 slide.
  - **Design asset:** a cut-out on a clear background, or an SVG with the molecule's colour, shadow, depth fade and lines on separate layers.
  - **Drawing sheet:** A4 or A3 landscape with the title block.
- **PNG, TIFF and SVG.** PNG and TIFF carry their resolution. SVG keeps each kind of mark on its own layer, in vector.
- **Projects** save the molecule and every setting to open again later.
- **Built-in help:** tooltips on every control, a quick start on the first visit, and a list of shortcuts under **?**.
