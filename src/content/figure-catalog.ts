// Only public illustrations selected for the library belong here. No user data.
export const toolSlugs = {
  mechanism: 'mechanism-diagram-generator',
  pathway: 'biological-pathway-generator',
  drug: 'drug-mechanism-of-action-diagram',
  workflow: 'experimental-workflow-generator',
  signal: 'cell-signaling-pathway-generator',
} as const;
export type ToolId = keyof typeof toolSlugs;
export const toolIds = Object.keys(toolSlugs) as ToolId[];

export const categories = [
  'mechanisms',
  'pathways',
  'drug',
  'workflows',
  'cell',
  'abstracts',
] as const;
type Category = (typeof categories)[number];
type Example = {
  slug: string;
  // The first category is the primary label used in cards and analytics.
  categories: [Category, ...Category[]];
  image: string;
  source: [title: string, url: string];
  tools: ToolId[];
  related: string[];
};
const communication = [
  'General Principles of Cell Communication',
  'https://www.ncbi.nlm.nih.gov/books/NBK26813/',
] as const;

// The illustrations are existing public site assets, recompressed for the gallery.
// The prompt text describes a new drawing. It is not a claim of exact reproduction.
export const examples = {
  signaling: {
    slug: 'signal-transduction-diagram',
    categories: ['pathways', 'cell'],
    image: 'signaling-cascade',
    tools: ['signal', 'pathway'],
    source: [
      'Pathways of Intracellular Signal Transduction',
      'https://www.ncbi.nlm.nih.gov/books/NBK9870/',
    ],
    related: ['inhibition', 'synapse', 'cell'],
  },
  inhibition: {
    slug: 'pathway-inhibition-diagram',
    categories: ['mechanisms', 'pathways', 'drug'],
    image: 'ai-mechanism-diagram-generator',
    tools: ['mechanism', 'drug'],
    source: [...communication],
    related: ['signaling', 'antibody', 'synapse'],
  },
  synapse: {
    slug: 'synaptic-transmission-diagram',
    categories: ['mechanisms', 'cell'],
    image: 'synapse-transmission',
    tools: ['mechanism', 'signal'],
    source: [
      'Synaptic Transmission',
      'https://www.ncbi.nlm.nih.gov/books/NBK27911/',
    ],
    related: ['signaling', 'cell', 'inhibition'],
  },
  delivery: {
    slug: 'drug-delivery-mechanism-diagram',
    categories: ['abstracts', 'drug', 'mechanisms'],
    image: 'rna-therapeutic-delivery',
    tools: ['drug', 'mechanism'],
    source: [
      'Lipid nanoparticles for mRNA delivery',
      'https://doi.org/10.1038/s41578-021-00358-0',
    ],
    related: ['antibody', 'inhibition', 'chip'],
  },
  antibody: {
    slug: 'antibody-target-binding-diagram',
    categories: ['drug', 'mechanisms'],
    image: 'therapeutic-response',
    tools: ['drug', 'signal'],
    source: [
      'Monoclonal Antibodies to Treat Cancer',
      'https://www.cancer.gov/about-cancer/treatment/types/immunotherapy/monoclonal-antibodies',
    ],
    related: ['delivery', 'signaling', 'inhibition'],
  },
  singlecell: {
    slug: 'single-cell-analysis-workflow',
    categories: ['workflows'],
    image: 'single-cell-workflow',
    tools: ['workflow'],
    source: [
      'Single cell RNA-seq analysis: From questions to clusters',
      'https://www.ebi.ac.uk/training/events/single-cell-rna-seq-analysis-questions-clusters/',
    ],
    related: ['microfluidics', 'chip', 'cell'],
  },
  microfluidics: {
    slug: 'microfluidic-workflow-diagram',
    categories: ['workflows'],
    image: 'microfluidic-workflow',
    tools: ['workflow'],
    source: [
      'The origins and the future of microfluidics',
      'https://doi.org/10.1038/nature05058',
    ],
    related: ['chip', 'singlecell', 'delivery'],
  },
  chip: {
    slug: 'organ-on-chip-diagram',
    categories: ['workflows', 'cell'],
    image: 'how-it-works-organ-chip',
    tools: ['workflow', 'mechanism'],
    source: [
      'Human organs-on-chips for disease modelling, drug development and personalized medicine',
      'https://doi.org/10.1038/s41576-022-00466-9',
    ],
    related: ['microfluidics', 'singlecell', 'cell'],
  },
  cell: {
    slug: 'animal-cell-structure-diagram',
    categories: ['cell'],
    image: 'cellular-architecture',
    tools: ['signal'],
    source: [
      'Intracellular Compartments and Protein Sorting',
      'https://www.ncbi.nlm.nih.gov/books/NBK21053/',
    ],
    related: ['synapse', 'signaling', 'chip'],
  },
  crispr: {
    slug: 'crispr-cas9-diagram',
    categories: ['pathways', 'mechanisms'],
    image: 'crispr-repair',
    tools: ['pathway', 'mechanism'],
    source: [
      'What is genome editing?',
      'https://www.genome.gov/about-genomics/policy-issues/what-is-Genome-Editing',
    ],
    related: ['signaling', 'inhibition', 'cell'],
  },
} as const satisfies Record<string, Example>;

export type ExampleId = keyof typeof examples;
export const exampleIds = Object.keys(examples) as ExampleId[];
export const findExample = (slug: unknown) =>
  exampleIds.find((id) => examples[id].slug === slug);
export const examplePath = (id: ExampleId) => '/templates/' + examples[id].slug;
export const toolPath = (id: ToolId) => '/' + toolSlugs[id];

export function artwork(id: ExampleId) {
  const guide = id === 'inhibition';
  return {
    src:
      '/imgs/' +
      (guide ? 'guides/' : 'templates/') +
      examples[id].image +
      '.webp',
    width: guide ? 1536 : 1200,
    height: guide ? 1024 : id === 'chip' || id === 'antibody' ? 800 : 600,
  };
}

const mechanismGuide = 'ai-mechanism-diagram-generator-guide';
export const tools = {
  mechanism: {
    fields: ['trigger', 'entities', 'relations', 'outcome', 'compartments'],
    examples: ['synapse', 'inhibition', 'delivery', 'crispr'],
    related: ['pathway', 'drug', 'signal'],
    guide: mechanismGuide,
  },
  pathway: {
    fields: ['start', 'intermediates', 'branches', 'feedback', 'endpoint'],
    examples: ['signaling', 'crispr', 'inhibition'],
    related: ['signal', 'mechanism'],
    guide: mechanismGuide,
  },
  drug: {
    fields: ['intervention', 'target', 'interaction', 'effect', 'evidence'],
    examples: ['delivery', 'antibody', 'inhibition'],
    related: ['mechanism', 'signal'],
    guide: 'graphical-abstract-generator-guide',
  },
  workflow: {
    fields: ['materials', 'steps', 'controls', 'readout'],
    examples: ['microfluidics', 'singlecell', 'chip'],
    related: ['mechanism', 'pathway'],
    guide: 'scientific-diagram-maker-guide',
  },
  signal: {
    fields: ['receptor', 'components', 'compartments', 'connections', 'output'],
    examples: ['cell', 'signaling', 'synapse', 'antibody'],
    related: ['pathway', 'drug'],
    guide: mechanismGuide,
  },
} as const satisfies Record<
  ToolId,
  { fields: string[]; examples: ExampleId[]; related: ToolId[]; guide: string }
>;

export const catalogPaths = [
  '/tools',
  ...toolIds.map(toolPath),
  ...exampleIds.map(examplePath),
];
export const catalogUpdated = '2026-12-17';

export function assemblePrompt(
  instruction: string,
  entries: Array<[string, string]>
) {
  const lines = entries.flatMap(([name, value]) =>
    value.trim() ? [name + ' — ' + value.trim()] : []
  );
  return lines.length ? [instruction, ...lines].join('\n') : '';
}
