import type { RWTopicBank } from './types.ts';

const RS_PROMPT = 'Which choice most effectively uses relevant information from the notes to accomplish this goal?';
const notes = (bullets: string[], goal: string) =>
  `While researching a topic, a student has taken the following notes:\n\n${bullets
    .map((b) => `• ${b}`)
    .join('\n')}\n\n${goal}`;

export const rhetoricalSynthesis: RWTopicBank = {
  domainSlug: 'expression-of-ideas',
  topicSlug: 'rhetorical-synthesis',
  codePrefix: 'RW-RSY',
  questions: [
    {
      n: 1,
      difficulty: 'easy',
      passage: notes(
        [
          "The Wright brothers' first powered airplane flight took place on December 17, 1903.",
          'It occurred near Kitty Hawk, North Carolina.',
          'The flight lasted 12 seconds.',
          'The aircraft traveled 120 feet.',
        ],
        'The student wants to emphasize how brief the flight was.'
      ),
      prompt: RS_PROMPT,
      choices: [
        'The Wright brothers made their first flight near Kitty Hawk, North Carolina.',
        "The Wright brothers' first powered flight, in 1903, lasted only 12 seconds.",
        "In 1903, the Wright brothers' aircraft traveled 120 feet.",
        'The Wright brothers made their first powered flight on December 17, 1903.',
      ],
      answer: 'B',
      explanation: [
        'The goal is to emphasize the brevity of the flight.',
        'The note about duration (12 seconds) is the most relevant, and the word "only" emphasizes how short it was.',
        'Choice B is correct.',
      ],
      hints: [
        'This gives the location, not the length of the flight.',
        '',
        'This gives the distance but does not emphasize brevity.',
        'This gives the date, not the length of the flight.',
      ],
    },
    {
      n: 2,
      difficulty: 'easy',
      passage: notes(
        [
          'The axolotl is a salamander native to lakes near Mexico City.',
          'Unlike most salamanders, axolotls retain juvenile features, such as external gills, throughout their lives.',
          'Axolotls can regenerate lost limbs and even parts of their hearts and brains.',
          'Scientists study axolotls to learn how regeneration might be applied in human medicine.',
        ],
        'The student wants to explain why scientists study axolotls.'
      ),
      prompt: RS_PROMPT,
      choices: [
        'The axolotl is a salamander native to lakes near Mexico City.',
        'Axolotls keep juvenile features, such as external gills, as adults.',
        'Unlike most salamanders, the axolotl retains its juvenile features throughout its life.',
        'Because axolotls can regenerate lost limbs and even parts of their hearts and brains, scientists study them to learn how regeneration might be applied in human medicine.',
      ],
      answer: 'D',
      explanation: [
        'The goal is to explain why scientists study axolotls.',
        'The notes link the axolotl\'s regenerative ability to scientists\' interest in human medicine.',
        'Choice D states both the reason and the purpose. Choice D is correct.',
      ],
      hints: [
        'This describes where axolotls live, not why scientists study them.',
        'This describes a physical trait but does not explain scientific interest.',
        'This compares axolotls with other salamanders but does not explain why they are studied.',
        '',
      ],
    },
    {
      n: 3,
      difficulty: 'easy',
      passage: notes(
        [
          'Mount Everest is 8,849 meters tall.',
          'It lies on the border between Nepal and China.',
          'K2 is 8,611 meters tall.',
          'It lies on the border between Pakistan and China.',
        ],
        'The student wants to compare the heights of the two mountains.'
      ),
      prompt: RS_PROMPT,
      choices: [
        'At 8,849 meters, Mount Everest is 238 meters taller than K2, which reaches 8,611 meters.',
        'Mount Everest lies on the border between Nepal and China.',
        'K2 lies on the border between Pakistan and China.',
        'Both Mount Everest and K2 lie partly in China.',
      ],
      answer: 'A',
      explanation: [
        'The goal is to compare the two mountains\' heights.',
        'Choice A gives both heights and the difference (8,849 - 8,611 = 238 meters).',
        'Choice A is correct.',
      ],
      hints: [
        '',
        'This gives location, not height, and mentions only one mountain.',
        'This gives location, not height, and mentions only one mountain.',
        'This compares locations, not heights.',
      ],
    },
    {
      n: 4,
      difficulty: 'medium',
      passage: notes(
        [
          'Faith Ringgold (1930–2024) was an American artist.',
          'She is known for "story quilts," which combine painting, quilted fabric, and handwritten text.',
          'Her story quilt Tar Beach (1988) depicts a girl imagining herself flying over New York City.',
          'Tar Beach was later adapted into a children\'s book (1991).',
        ],
        'The student wants to introduce Tar Beach to an audience unfamiliar with Faith Ringgold.'
      ),
      prompt: RS_PROMPT,
      choices: [
        'Tar Beach depicts a girl imagining herself flying over New York City.',
        'Faith Ringgold was an American artist who lived from 1930 to 2024.',
        'American artist Faith Ringgold\'s Tar Beach (1988) is a "story quilt," combining painting, quilted fabric, and text, that depicts a girl imagining herself flying over New York City.',
        "Ringgold's Tar Beach was adapted into a children's book in 1991.",
      ],
      answer: 'C',
      explanation: [
        'An audience unfamiliar with Ringgold needs to know who she is and what kind of work Tar Beach is.',
        'Choice C identifies Ringgold as an American artist, explains what a story quilt is, and describes what Tar Beach shows.',
        'Choice C is correct.',
      ],
      hints: [
        'This describes Tar Beach but never identifies Ringgold or what kind of artwork it is.',
        'This introduces Ringgold but not Tar Beach.',
        '',
        'This assumes the audience already knows who Ringgold is and what Tar Beach is.',
      ],
    },
    {
      n: 5,
      difficulty: 'medium',
      passage: notes(
        [
          'Alligators and crocodiles are both large reptiles.',
          'Alligators have wide, U-shaped snouts.',
          'Crocodiles have narrower, V-shaped snouts.',
          'Alligators live mainly in freshwater, while many crocodiles tolerate saltwater.',
        ],
        'The student wants to emphasize a difference in the appearance of alligators and crocodiles.'
      ),
      prompt: RS_PROMPT,
      choices: [
        'While alligators have wide, U-shaped snouts, crocodiles have narrower, V-shaped snouts.',
        'Alligators and crocodiles are both large reptiles.',
        'Alligators live mainly in freshwater, while many crocodiles tolerate saltwater.',
        'Crocodiles have narrower, V-shaped snouts.',
      ],
      answer: 'A',
      explanation: [
        'The goal asks for a difference in appearance.',
        'Snout shape is a feature of appearance, and Choice A contrasts the two animals using "While."',
        'Choice A is correct.',
      ],
      hints: [
        '',
        'This states a similarity, not a difference.',
        'This is a difference in habitat, not appearance.',
        'This describes only crocodiles, so it does not emphasize a difference.',
      ],
    },
    {
      n: 6,
      difficulty: 'medium',
      passage: notes(
        [
          'A research team tracked the daily step counts and health of 2,000 adults over ten years.',
          'Participants who walked at least 7,000 steps a day had a 50 to 70 percent lower risk of dying during the study than those who walked fewer steps.',
          'Walking more than 10,000 steps a day was not associated with any further reduction in risk.',
          'The researchers concluded that the health benefits of walking may level off at a lower step count than is commonly recommended.',
        ],
        "The student wants to present the study's conclusion and the evidence for it."
      ),
      prompt: RS_PROMPT,
      choices: [
        'A research team tracked the daily step counts and health of 2,000 adults over ten years.',
        'Researchers concluded that the health benefits of walking may level off at a lower step count than is commonly recommended, since walking more than 10,000 steps a day brought no further reduction in risk.',
        'Participants who walked at least 7,000 steps a day had a lower risk of dying during the study.',
        "The researchers compared participants' step counts over a ten-year period.",
      ],
      answer: 'B',
      explanation: [
        'The goal has two parts: the conclusion and the evidence for it.',
        'Choice B states the conclusion (benefits may level off) and gives the supporting evidence (no extra benefit above 10,000 steps).',
        'Choice B is correct.',
      ],
      hints: [
        "This describes the study's method, not its conclusion.",
        '',
        'This gives a finding but not the conclusion that benefits level off.',
        "This describes the study's method, not its conclusion.",
      ],
    },
    {
      n: 7,
      difficulty: 'medium',
      passage: notes(
        [
          'In 1886, Josephine Cochrane received a patent for a dishwasher.',
          'Cochrane was a wealthy socialite from Illinois.',
          'She wanted a machine that would wash dishes faster than her servants could, without chipping her fine china.',
          'Her design used water pressure aimed at dishes held in wire compartments.',
        ],
        "The student wants to explain the purpose of Cochrane's invention."
      ),
      prompt: RS_PROMPT,
      choices: [
        'Josephine Cochrane, a wealthy socialite from Illinois, received a patent in 1886.',
        "Cochrane's dishwasher used water pressure aimed at dishes held in wire compartments.",
        'In 1886, Josephine Cochrane received a patent for a dishwasher.',
        'Josephine Cochrane designed her dishwasher to clean dishes faster than her servants could, without chipping her fine china.',
      ],
      answer: 'D',
      explanation: [
        'The goal is to explain the purpose (why the invention was made).',
        'The note about washing dishes faster without chipping china gives that purpose.',
        'Choice D is correct.',
      ],
      hints: [
        'This identifies Cochrane but not the purpose of her invention.',
        'This explains how the dishwasher worked, not why it was created.',
        'This gives the date of the patent, not the purpose.',
        '',
      ],
    },
    {
      n: 8,
      difficulty: 'hard',
      passage: notes(
        [
          "Chinua Achebe's novel Things Fall Apart (1958) and Ngũgĩ wa Thiong'o's novel Weep Not, Child (1964) both depict the effects of British colonialism on African communities.",
          'Things Fall Apart is set among the Igbo people of what is now Nigeria.',
          'Weep Not, Child is set in Kenya during the Mau Mau uprising.',
          'Both novels follow characters whose families are transformed by colonial rule.',
        ],
        'The student wants to emphasize a similarity between the two novels while acknowledging a difference.'
      ),
      prompt: RS_PROMPT,
      choices: [
        'Things Fall Apart is set in Nigeria, while Weep Not, Child is set in Kenya.',
        'Both Things Fall Apart and Weep Not, Child depict the effects of British colonialism on African communities.',
        'Although Things Fall Apart is set among the Igbo of Nigeria and Weep Not, Child in Kenya during the Mau Mau uprising, both novels depict the effects of British colonialism on African communities.',
        "Achebe's Things Fall Apart was published six years before Ngũgĩ's Weep Not, Child.",
      ],
      answer: 'C',
      explanation: [
        'The goal requires two things: emphasizing a similarity and acknowledging a difference.',
        'Choice C acknowledges the different settings in an "Although" clause and emphasizes the shared subject in the main clause.',
        'Choice C is correct.',
      ],
      hints: [
        'This states only a difference.',
        'This states only a similarity.',
        '',
        'This gives a difference in publication dates but no similarity.',
      ],
    },
    {
      n: 9,
      difficulty: 'hard',
      passage: notes(
        [
          'Scientists have long studied how animals use Earth\'s magnetic field to navigate.',
          'Sea turtles return to the beaches where they hatched to lay their own eggs, sometimes decades later.',
          'Studies suggest that turtles do so partly by remembering the unique magnetic signature of their natal beach.',
          'Salmon also appear to use magnetic signatures to locate the rivers where they hatched.',
        ],
        'The student wants to make a generalization about how some animals return to their birthplaces.'
      ),
      prompt: RS_PROMPT,
      choices: [
        'Some animals, including sea turtles and salmon, appear to find their way back to their birthplaces partly by using the unique magnetic signatures of those locations.',
        'Sea turtles return to the beaches where they hatched, sometimes decades later.',
        "Scientists have long studied how animals use Earth's magnetic field to navigate.",
        'Salmon appear to use magnetic signatures to locate the rivers where they hatched.',
      ],
      answer: 'A',
      explanation: [
        'A generalization makes a broad statement that applies to more than one case.',
        'Choice A draws on both the turtle and salmon examples to state a general pattern about "some animals."',
        'Choice A is correct.',
      ],
      hints: [
        '',
        'This describes one species and does not explain how it returns.',
        'This describes a field of study, not how animals return to their birthplaces.',
        'This describes only salmon, so it is a specific example rather than a generalization.',
      ],
    },
    {
      n: 10,
      difficulty: 'hard',
      passage: notes(
        [
          'In 2015, scientists announced the discovery of Homo naledi, an extinct species of hominin, in the Rising Star cave system in South Africa.',
          'More than 1,500 fossil elements were recovered from the cave.',
          'Homo naledi combined humanlike features, such as its feet, with more primitive features, such as a small brain.',
          'The fossils were later dated to between about 236,000 and 335,000 years ago, meaning Homo naledi may have coexisted with early Homo sapiens.',
        ],
        "The student wants to emphasize what is surprising about the age of the fossils."
      ),
      prompt: RS_PROMPT,
      choices: [
        'The Homo naledi fossils discovered in South Africa are between about 236,000 and 335,000 years old.',
        'Despite its small brain and other primitive features, Homo naledi lived as recently as about 236,000 years ago, meaning it may have coexisted with early Homo sapiens.',
        'More than 1,500 fossil elements of Homo naledi were recovered from the Rising Star cave system.',
        'In 2015, scientists announced the discovery of Homo naledi, an extinct hominin species.',
      ],
      answer: 'B',
      explanation: [
        'To show what is surprising, the sentence must contrast the fossils\' age with something unexpected.',
        'Choice B contrasts the species\' primitive features with its recent age and notes it may have coexisted with Homo sapiens.',
        'Choice B is correct.',
      ],
      hints: [
        'This states the age but does not explain why it is surprising.',
        '',
        'This gives the number of fossils, not their age.',
        'This gives the discovery date, not the age of the fossils.',
      ],
    },
  ],
};

const TR_PROMPT = 'Which choice completes the text with the most logical transition?';

export const transitions: RWTopicBank = {
  domainSlug: 'expression-of-ideas',
  topicSlug: 'transitions',
  codePrefix: 'RW-TRN',
  questions: [
    {
      n: 1,
      difficulty: 'easy',
      passage:
        'Octopuses have three hearts. Two of them pump blood through the gills, where it picks up oxygen. ______ the third heart circulates that oxygen-rich blood to the rest of the body.',
      prompt: TR_PROMPT,
      choices: ['Meanwhile,', 'Therefore,', 'For example,', 'Similarly,'],
      answer: 'A',
      explanation: [
        'The text describes what different hearts do at the same time.',
        '"Meanwhile" introduces a simultaneous, related action.',
        'Choice A is correct.',
      ],
      hints: [
        '',
        'The third heart\'s role is not a result of the first two hearts\' role.',
        'The third heart is not an example of the first two.',
        'The third heart does something different, so "Similarly" is illogical.',
      ],
    },
    {
      n: 2,
      difficulty: 'easy',
      passage:
        'Bamboo is one of the fastest-growing plants on Earth; some species can grow nearly a meter in a single day. ______ bamboo is often promoted as a renewable building material.',
      prompt: TR_PROMPT,
      choices: ['However,', 'For instance,', 'For this reason,', 'In contrast,'],
      answer: 'C',
      explanation: [
        'The first sentence gives a fact: bamboo grows very quickly.',
        'The second sentence gives a consequence: it is promoted as renewable.',
        '"For this reason" signals cause and effect. Choice C is correct.',
      ],
      hints: [
        'The second sentence follows from the first rather than contradicting it.',
        'The second sentence is a result, not an example.',
        '',
        'There is no contrast between the two sentences.',
      ],
    },
    {
      n: 3,
      difficulty: 'easy',
      passage:
        'Many people believe that bats are blind. ______ all bat species can see, and some, such as fruit bats, have excellent vision.',
      prompt: TR_PROMPT,
      choices: ['Similarly,', 'In fact,', 'As a result,', 'For example,'],
      answer: 'B',
      explanation: [
        'The first sentence describes a common belief; the second corrects it.',
        '"In fact" introduces the truth in contrast to a misconception.',
        'Choice B is correct.',
      ],
      hints: [
        'The second sentence contradicts the first rather than extending it.',
        '',
        "Bats' vision is not a result of people's beliefs.",
        'The second sentence corrects the belief; it is not an example of it.',
      ],
    },
    {
      n: 4,
      difficulty: 'medium',
      passage:
        "Ada Lovelace is often called the first computer programmer. In 1843, she published extensive notes on Charles Babbage's proposed Analytical Engine. ______ these notes included an algorithm for calculating Bernoulli numbers, widely regarded as the first program intended to be carried out by a machine.",
      prompt: TR_PROMPT,
      choices: ['Nevertheless,', 'Instead,', 'In comparison,', 'Notably,'],
      answer: 'D',
      explanation: [
        'The final sentence highlights an especially important detail about the notes just mentioned.',
        'This detail explains why Lovelace is called the first programmer.',
        '"Notably" emphasizes a significant point. Choice D is correct.',
      ],
      hints: [
        'Nothing in the final sentence contrasts with the previous one.',
        'The algorithm was part of the notes, not a replacement for them.',
        'The final sentence does not compare two things.',
        '',
      ],
    },
    {
      n: 5,
      difficulty: 'medium',
      passage:
        'Early telescopes used glass lenses to bend light. These telescopes suffered from chromatic aberration, a blurring caused by different colors of light bending at slightly different angles. ______ Isaac Newton built a telescope that used a curved mirror rather than a lens, avoiding the problem altogether.',
      prompt: TR_PROMPT,
      choices: ['To address this issue,', 'Likewise,', 'In other words,', 'Even so,'],
      answer: 'A',
      explanation: [
        'The text first describes a problem (chromatic aberration).',
        "Newton's mirror telescope is a solution to that problem.",
        '"To address this issue" introduces a solution. Choice A is correct.',
      ],
      hints: [
        '',
        "Newton's telescope differs from lens telescopes; it is not a similar case.",
        'The final sentence presents a new development, not a restatement.',
        '"Even so" suggests something happened despite the problem, but Newton\'s design solved the problem.',
      ],
    },
    {
      n: 6,
      difficulty: 'medium',
      passage:
        'Coffee was first cultivated as a crop on the Arabian Peninsula, in what is now Yemen. ______ it spread to Persia, Egypt, and the Ottoman Empire, and later to Europe.',
      prompt: TR_PROMPT,
      choices: ['Conversely,', 'In short,', 'From there,', 'Regardless,'],
      answer: 'C',
      explanation: [
        'The text traces the spread of coffee from one place to others.',
        '"From there" signals movement onward from the place just mentioned.',
        'Choice C is correct.',
      ],
      hints: [
        'There is no opposition between the two sentences.',
        'The second sentence adds new information; it does not summarize.',
        '',
        '"Regardless" implies the spread happened despite something, but nothing is being disregarded.',
      ],
    },
    {
      n: 7,
      difficulty: 'medium',
      passage:
        "When the Impressionists first exhibited their work in Paris in the 1870s, many critics dismissed the paintings as unfinished sketches. ______ the movement eventually came to be regarded as one of the most important in the history of Western art.",
      prompt: TR_PROMPT,
      choices: ['Consequently,', 'Nonetheless,', 'Specifically,', 'Therefore,'],
      answer: 'B',
      explanation: [
        'The first sentence describes early rejection; the second describes later acclaim.',
        'These ideas contrast: the movement became important despite early criticism.',
        '"Nonetheless" signals that something happened in spite of what came before. Choice B is correct.',
      ],
      hints: [
        'Critics\' dismissal did not cause later acclaim.',
        '',
        'The second sentence does not give a more specific detail about the first.',
        'The acclaim is not a result of the dismissal.',
      ],
    },
    {
      n: 8,
      difficulty: 'hard',
      passage:
        'Some economists argue that raising the minimum wage reduces employment, since businesses facing higher labor costs will hire fewer workers. A well-known 1994 study of fast-food restaurants in New Jersey and neighboring Pennsylvania, ______ found no such reduction after New Jersey raised its minimum wage.',
      prompt: TR_PROMPT,
      choices: ['for example,', 'therefore,', 'similarly,', 'however,'],
      answer: 'D',
      explanation: [
        'The first sentence presents a prediction: higher minimum wages reduce employment.',
        'The study "found no such reduction," which contradicts that prediction.',
        '"However" signals contrast. Choice D is correct.',
      ],
      hints: [
        'The study contradicts the argument rather than illustrating it.',
        'The study\'s finding is not a result of the economists\' argument.',
        'The study challenges the argument rather than agreeing with it.',
        '',
      ],
    },
    {
      n: 9,
      difficulty: 'hard',
      passage:
        'Many species of fig tree can be pollinated by only a single species of tiny wasp, and each of those wasp species can reproduce only inside the flowers of its partner fig. ______ the extinction of either partner would likely doom the other.',
      prompt: TR_PROMPT,
      choices: ['Thus,', 'Still,', 'By contrast,', 'Furthermore,'],
      answer: 'A',
      explanation: [
        'The first sentence explains that each partner depends entirely on the other.',
        'The second sentence draws a logical conclusion from that dependence.',
        '"Thus" signals a conclusion. Choice A is correct.',
      ],
      hints: [
        '',
        '"Still" signals a contrast, but the second sentence follows from the first.',
        'There is no contrast between the two sentences.',
        '"Furthermore" adds a separate point, but the second sentence is a consequence of the first.',
      ],
    },
    {
      n: 10,
      difficulty: 'hard',
      passage:
        "Historian Carmen Ruiz's early work focused on political elites: kings, generals, and government ministers. Her later books, ______ shift attention to ordinary people, drawing on diaries, letters, and court records to reconstruct everyday life.",
      prompt: TR_PROMPT,
      choices: ['accordingly,', 'for instance,', 'by contrast,', 'in addition,'],
      answer: 'C',
      explanation: [
        'Ruiz\'s early work focused on elites; her later work focuses on ordinary people.',
        'These are opposite focuses.',
        '"By contrast" signals the difference. Choice C is correct.',
      ],
      hints: [
        'The later focus is not a consequence of the earlier focus.',
        'The later books are not examples of the early work.',
        '',
        '"In addition" suggests a continuation of the same focus, but the focus changes.',
      ],
    },
  ],
};
