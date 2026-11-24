export interface TopicDef {
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
}

export interface DomainDef {
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  topics: TopicDef[];
}

export interface SubjectDef {
  slug: 'reading-writing' | 'math';
  name: string;
  description: string;
  sortOrder: number;
  domains: DomainDef[];
}

export const DIGITAL_SAT_CURRICULUM: SubjectDef[] = [
  {
    slug: 'reading-writing',
    name: 'Reading & Writing',
    description:
      'Master literary analysis, rhetorical synthesis, evidence evaluation, and Standard English conventions.',
    sortOrder: 1,
    domains: [
      {
        slug: 'craft-and-structure',
        name: 'Craft and Structure',
        description: 'Comprehension, vocabulary in context, text purpose, and cross-text analysis.',
        sortOrder: 1,
        topics: [
          {
            slug: 'cross-text-connections',
            name: 'Cross-Text Connections',
            description: 'Compare viewpoints, claims, and evidence across two short paired passages.',
            sortOrder: 1,
          },
          {
            slug: 'text-structure-and-purpose',
            name: 'Text Structure and Purpose',
            description: 'Analyze overall organization and the function of specific sentences.',
            sortOrder: 2,
          },
          {
            slug: 'words-in-context',
            name: 'Words in Context',
            description: 'Select the most precise academic word or phrase based on contextual clues.',
            sortOrder: 3,
          },
        ],
      },
      {
        slug: 'expression-of-ideas',
        name: 'Expression of Ideas',
        description: 'Effective use of transitions and synthesis of research notes.',
        sortOrder: 2,
        topics: [
          {
            slug: 'rhetorical-synthesis',
            name: 'Rhetorical Synthesis',
            description: 'Combine bulleted research notes to achieve a specific rhetorical goal.',
            sortOrder: 1,
          },
          {
            slug: 'transitions',
            name: 'Transitions',
            description: 'Choose the most logical conjunctive adverb or transitional phrase between ideas.',
            sortOrder: 2,
          },
        ],
      },
      {
        slug: 'information-and-ideas',
        name: 'Information and Ideas',
        description: 'Central claims, textual and quantitative evidence, and logical inferences.',
        sortOrder: 3,
        topics: [
          {
            slug: 'central-ideas-and-details',
            name: 'Central Ideas and Details',
            description: 'Identify the main claim or specific supporting details in a passage.',
            sortOrder: 1,
          },
          {
            slug: 'command-of-evidence',
            name: 'Command of Evidence',
            description: 'Evaluate which textual quote or data point best supports or weakens a claim.',
            sortOrder: 2,
          },
          {
            slug: 'inferences',
            name: 'Inferences',
            description: 'Draw the most logically sound conclusion from the provided information.',
            sortOrder: 3,
          },
        ],
      },
      {
        slug: 'standard-english-conventions',
        name: 'Standard English Conventions',
        description: 'Sentence boundaries, punctuation, verb forms, pronouns, and modifiers.',
        sortOrder: 4,
        topics: [
          {
            slug: 'boundaries',
            name: 'Boundaries',
            description: 'Correctly join or separate independent and dependent clauses with punctuation.',
            sortOrder: 1,
          },
          {
            slug: 'form-structure-and-sense',
            name: 'Form, Structure, and Sense',
            description: 'Ensure subject-verb agreement, tense consistency, pronoun clarity, and modifier placement.',
            sortOrder: 2,
          },
        ],
      },
    ],
  },
  {
    slug: 'math',
    name: 'Math',
    description:
      'Build speed and precision across Algebra, Advanced Math, Problem-Solving & Data Analysis, and Geometry.',
    sortOrder: 2,
    domains: [
      {
        slug: 'algebra',
        name: 'Algebra',
        description: 'Linear equations, linear functions, systems, and inequalities.',
        sortOrder: 1,
        topics: [
          {
            slug: 'linear-equations-one-variable',
            name: 'Linear equations in one variable',
            description: 'Solve and interpret one-variable linear equations and conditions for solutions.',
            sortOrder: 1,
          },
          {
            slug: 'linear-functions',
            name: 'Linear functions',
            description: 'Model constant rates of change and interpret slope and intercepts.',
            sortOrder: 2,
          },
          {
            slug: 'linear-equations-two-variables',
            name: 'Linear equations in two variables',
            description: 'Graph and relate two variables constrained by a linear equation.',
            sortOrder: 3,
          },
          {
            slug: 'systems-linear-equations',
            name: 'Systems of two linear equations in two variables',
            description: 'Solve linear systems and determine when systems have zero, one, or infinite solutions.',
            sortOrder: 4,
          },
          {
            slug: 'linear-inequalities',
            name: 'Linear inequalities in one or two variables',
            description: 'Model real-world constraints and interpret solution regions of inequalities.',
            sortOrder: 5,
          },
        ],
      },
      {
        slug: 'advanced-math',
        name: 'Advanced Math',
        description: 'Polynomials, quadratics, exponentials, radicals, and rational expressions.',
        sortOrder: 2,
        topics: [
          {
            slug: 'equivalent-expressions',
            name: 'Equivalent expressions',
            description: 'Factor, expand, and rewrite algebraic, rational, and exponential expressions.',
            sortOrder: 1,
          },
          {
            slug: 'nonlinear-equations-systems',
            name: 'Nonlinear equations in one variable and systems of equations in two variables',
            description: 'Solve quadratic, radical, rational, and mixed linear-nonlinear systems.',
            sortOrder: 2,
          },
          {
            slug: 'nonlinear-functions',
            name: 'Nonlinear functions',
            description: 'Analyze quadratic, exponential, and polynomial graphs, vertices, and growth factors.',
            sortOrder: 3,
          },
        ],
      },
      {
        slug: 'problem-solving-and-data-analysis',
        name: 'Problem-Solving and Data Analysis',
        description: 'Ratios, percentages, statistics, probability, and study design.',
        sortOrder: 3,
        topics: [
          {
            slug: 'ratios-rates-proportions-units',
            name: 'Ratios, rates, proportional relationships, and units',
            description: 'Convert units and solve proportional rate problems.',
            sortOrder: 1,
          },
          {
            slug: 'percentages',
            name: 'Percentages',
            description: 'Compute percent increase, decrease, discounts, and compound percent changes.',
            sortOrder: 2,
          },
          {
            slug: 'one-variable-data',
            name: 'One-variable data: Distributions and measures of center and spread',
            description: 'Compare mean, median, range, and standard deviation across distributions.',
            sortOrder: 3,
          },
          {
            slug: 'two-variable-data',
            name: 'Two-variable data: Models and scatterplots',
            description: 'Interpret lines of best fit, residuals, and nonlinear scatterplot models.',
            sortOrder: 4,
          },
          {
            slug: 'probability-conditional',
            name: 'Probability and conditional probability',
            description: 'Calculate probabilities and conditional probabilities from two-way tables.',
            sortOrder: 5,
          },
          {
            slug: 'inference-sample-statistics',
            name: 'Inference from sample statistics and margin of error',
            description: 'Generalize sample estimates to populations using margin of error.',
            sortOrder: 6,
          },
          {
            slug: 'evaluating-statistical-claims',
            name: 'Evaluating statistical claims: Observational studies and experiments',
            description: 'Assess random sampling, random assignment, and causal conclusions.',
            sortOrder: 7,
          },
        ],
      },
      {
        slug: 'geometry-and-trigonometry',
        name: 'Geometry and Trigonometry',
        description: 'Area, volume, angles, triangles, trigonometry, and circle equations.',
        sortOrder: 4,
        topics: [
          {
            slug: 'area-and-volume',
            name: 'Area and volume',
            description: 'Calculate perimeter, area, surface area, and volume of 2D and 3D figures.',
            sortOrder: 1,
          },
          {
            slug: 'lines-angles-triangles',
            name: 'Lines, angles, and triangles',
            description: 'Apply parallel line theorems, triangle sum, congruence, and similarity.',
            sortOrder: 2,
          },
          {
            slug: 'right-triangles-trigonometry',
            name: 'Right triangles and trigonometry',
            description: 'Use Pythagorean theorem, special right triangles, and sine/cosine/tangent ratios.',
            sortOrder: 3,
          },
          {
            slug: 'circles',
            name: 'Circles',
            description: 'Apply arc length, sector area, inscribed angles, and circle equations.',
            sortOrder: 4,
          },
        ],
      },
    ],
  },
];
