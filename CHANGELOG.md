# Changelog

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
