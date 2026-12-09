// Molecules that come with the app, and fetching others from the RCSB Protein Data Bank. PDB data are free of
// copyright (CC0); each sample is credited to its authors in the README.

export interface Sample {
  id: string
  name: string
  file: string
  /** Assembly to build on opening, if the file's asymmetric unit isn't the working molecule. */
  assembly?: string
  about: string
}

export const SAMPLES: Sample[] = [
  { id: '1T64', name: 'HDAC8 with trichostatin A', file: '1T64.cif.gz', about: 'Histone deacetylase 8 holding an inhibitor, named first in PDB-101’s article on histone deacetylases.' },
  { id: '4HHB', name: 'Haemoglobin', file: '4HHB.cif.gz', about: 'Deoxy human haemoglobin: two alpha and two beta chains, each with its haem.' },
  { id: '1CRN', name: 'Crambin', file: '1CRN.cif.gz', about: 'A small plant protein of 46 residues, often the first structure people draw.' },
  { id: '1BNA', name: 'B-DNA dodecamer', file: '1BNA.cif.gz', about: 'Twelve base pairs of DNA, the Dickerson dodecamer.' },
  { id: '1A34', name: 'Satellite tobacco mosaic virus', file: '1A34.cif.gz', assembly: '1', about: 'A virus shell of 60 proteins round the ordered part of its RNA, built from the file’s assembly.' },
]

/** PDB IDs: four characters starting with a digit, or the extended pdb_0000xxxx form. */
export function cleanPdbId(raw: string): string | null {
  const t = raw.trim().toUpperCase()
  if (/^[1-9][A-Z0-9]{3}$/.test(t)) return t
  if (/^PDB_[0-9A-Z]{8}$/.test(t)) return t.toLowerCase()
  return null
}

export function rcsbUrl(id: string) {
  return `https://files.rcsb.org/download/${id}.cif`
}

export function sampleUrl(sample: Sample) {
  return `${import.meta.env.BASE_URL}samples/${sample.file}`
}

/**
 * Downloads an entry as mmCIF. RCSB's file server answers a missing entry with a 404 that has no CORS header, so the
 * browser reports it as a network failure; the data API's answer, which has the header, tells the two apart.
 */
export async function downloadEntry(id: string, get: typeof fetch = fetch): Promise<ArrayBuffer> {
  let res: Response
  try {
    res = await get(rcsbUrl(id))
  } catch {
    let exists: boolean | null = null
    try {
      exists = (await get(`https://data.rcsb.org/rest/v1/core/entry/${id}`)).status !== 404
    } catch {
      exists = null
    }
    if (exists === false) throw new Error(`The RCSB PDB has no entry ${id}. Check the ID at rcsb.org.`)
    throw new Error('The RCSB Protein Data Bank couldn’t be reached. Check the connection and try again.')
  }
  if (res.status === 404) throw new Error(`The RCSB PDB has no entry ${id}. Check the ID at rcsb.org.`)
  if (!res.ok) throw new Error(`The RCSB PDB answered ${res.status}. Try again in a moment.`)
  return await res.arrayBuffer()
}
