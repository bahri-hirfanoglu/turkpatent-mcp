#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { naceToNice } from './nace.js'
import { search, searchSimilar, getDetails, withBrowser } from './turkpatent.js'

const NOTE = 'These results are not legal advice; consult a trademark attorney for a definitive assessment.'

const text = z.string().trim().min(1).max(200)
const nice = z.array(z.number().int().min(1).max(45)).max(45).optional().describe('Nice classes (1-45)')
const nace = z.array(z.string().trim().min(1)).max(20).optional().describe('NACE codes (e.g. 47.91), converted to Nice classes')
const limit = z.number().int().min(1).max(100).default(20).describe('Maximum number of records to return')

function resolveClasses(input) {
  const naceMapping = input.nace?.length ? naceToNice(input.nace) : []
  const niceClasses = [...new Set([...(input.nice ?? []), ...naceMapping.flatMap((e) => e.nice)])].sort((a, b) => a - b)
  return { niceClasses, naceMapping }
}

const server = new McpServer({ name: 'turkpatent-mcp', version: '1.0.0' })

function tool(name, description, shape, openWorldHint, run) {
  server.registerTool(name, {
    description,
    inputSchema: z.strictObject(shape),
    annotations: { readOnlyHint: true, openWorldHint },
  }, async (input) => ({ content: [{ type: 'text', text: JSON.stringify(await run(input), null, 2) }] }))
}

tool('search_trademarks', 'Search the TÜRKPATENT (Turkish Patent and Trademark Office) trademark database by trademark name and/or applicant/owner. A null status means "unknown", not that the trademark is valid or invalid.', {
  name: text.optional().describe('Trademark name'),
  owner: text.optional().describe('Applicant/owner (only "starts_with" or "exact"; with "contains", "starts_with" is applied)'),
  match: z.enum(['contains', 'starts_with', 'exact']).default('contains'),
  nice,
  nace,
  limit,
}, true, async (input) => {
  if (!input.name && !input.owner) throw new Error('At least one of "name" or "owner" is required.')
  if (input.name && input.name.length < 3 && input.match !== 'exact') {
    throw new Error('Trademark names shorter than 3 characters can only be searched with match="exact".')
  }
  const { niceClasses, naceMapping } = resolveClasses(input)
  const { total, results } = await withBrowser((page) => search(page, { ...input, nice: niceClasses }))
  return { total, returned: results.length, niceClasses, naceMapping, results, note: NOTE }
})

tool('find_similar_trademarks', 'Find TÜRKPATENT (Turkey) trademarks similar to a given name, e.g. to check for confusingly similar marks before filing. Runs several "contains" queries and ranks the matches by a 0-100 similarity score. Only the first page (20 records) of each query is examined.', {
  name: text.refine((s) => s.replace(/\s/g, '').length >= 3, 'Trademark name must be at least 3 characters').describe('Trademark name'),
  nice,
  nace,
  limit,
}, true, async (input) => {
  const { niceClasses, naceMapping } = resolveClasses(input)
  const { queries, results } = await withBrowser((page) => searchSimilar(page, { name: input.name, nice: niceClasses }))
  const incomplete = queries.some((q) => q.error || q.examined < q.total)
  const selected = results.slice(0, input.limit)
  return {
    ...(incomplete && { incomplete, warning: 'Incomplete scan: not all results of some queries were examined, or a query failed. Do not conclude that no similar trademark exists.' }),
    queries,
    niceClasses,
    naceMapping,
    returned: selected.length,
    results: selected,
    note: NOTE,
  }
})

tool('get_trademark', 'Get the details and processing history of a TÜRKPATENT (Turkey) trademark file by its application number.', {
  applicationNo: z.string().trim().regex(/^\d{4}\/\d{1,8}$/, 'Application number must look like 2026/016213 (details of well-known mark records starting with T/ are not supported)'),
}, true, async ({ applicationNo }) => {
  const result = await withBrowser((page) => getDetails(page, applicationNo))
  return result ? { ...result, note: NOTE } : { message: `No trademark record found with application number ${applicationNo}.`, note: NOTE }
})

tool('nace_to_nice', 'Convert NACE business activity codes to the related Nice trademark classes used by TÜRKPATENT (does not open a browser).', {
  nace: z.array(z.string().trim().min(1)).min(1).max(20).describe('NACE codes'),
}, false, ({ nace }) => naceToNice(nace))

await server.connect(new StdioServerTransport())
