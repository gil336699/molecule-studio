# Changelog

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
