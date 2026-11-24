import type { RWTopicBank } from './types.ts';

const SEC_PROMPT = 'Which choice completes the text so that it conforms to the conventions of Standard English?';

export const boundaries: RWTopicBank = {
  domainSlug: 'standard-english-conventions',
  topicSlug: 'boundaries',
  codePrefix: 'RW-BND',
  questions: [
    {
      n: 1,
      difficulty: 'easy',
      subtopic: 'Linking clauses',
      passage:
        'The Atacama Desert in northern Chile is one of the driest places on Earth ______ some areas of the desert receive less than one millimeter of rain per year.',
      prompt: SEC_PROMPT,
      choices: ['Earth, some', 'Earth; some', 'Earth some', 'Earth, and, some'],
      answer: 'B',
      explanation: [
        '"The Atacama Desert . . . is one of the driest places on Earth" is an independent clause, and so is "some areas of the desert receive less than one millimeter of rain per year."',
        'Two independent clauses can be joined with a semicolon.',
        'Choice B uses a semicolon correctly. Choice B is correct.',
      ],
      hints: [
        'A comma alone between two independent clauses creates a comma splice.',
        '',
        'With no punctuation, the two independent clauses form a run-on sentence.',
        'The comma after "and" is unnecessary and incorrect.',
      ],
    },
    {
      n: 2,
      difficulty: 'easy',
      subtopic: 'Linking clauses',
      passage:
        'Mexican painter Frida Kahlo created about 55 self-portraits ______ many of them explore themes of identity, physical pain, and Mexican culture.',
      prompt: SEC_PROMPT,
      choices: ['self-portraits, many', 'self-portraits many', 'self-portraits, many,', 'self-portraits. Many'],
      answer: 'D',
      explanation: [
        'Both "Mexican painter Frida Kahlo created about 55 self-portraits" and "many of them explore themes . . ." are independent clauses.',
        'A period correctly separates them into two sentences.',
        'Choice D is correct.',
      ],
      hints: [
        'This creates a comma splice.',
        'This creates a run-on sentence.',
        'This creates a comma splice and adds an incorrect comma before "of them."',
        '',
      ],
    },
    {
      n: 3,
      difficulty: 'easy',
      subtopic: 'Supplements',
      passage:
        "The novel's narrator, a retired sea captain named Elias Brand ______ recounts his voyages with a mixture of pride and regret.",
      prompt: SEC_PROMPT,
      choices: ['Brand,', 'Brand;', 'Brand:', 'Brand'],
      answer: 'A',
      explanation: [
        'The phrase "a retired sea captain named Elias Brand" is a supplementary description of "The novel\'s narrator."',
        'It opens with a comma after "narrator," so it must close with a matching comma.',
        'Choice A is correct.',
      ],
      hints: [
        '',
        'A semicolon cannot separate a subject from its verb ("narrator . . . recounts").',
        'A colon cannot separate a subject from its verb.',
        'The supplementary phrase must be closed with a comma to match the comma after "narrator."',
      ],
    },
    {
      n: 4,
      difficulty: 'medium',
      subtopic: 'Colons',
      passage:
        "Marine biologist Sylvia Earle has spent her career advocating for one central cause ______ the protection of the world's oceans.",
      prompt: SEC_PROMPT,
      choices: ['cause; the', 'cause, and the', 'cause: the', 'cause the'],
      answer: 'C',
      explanation: [
        'The first part of the sentence is an independent clause that sets up "one central cause."',
        'What follows ("the protection of the world\'s oceans") identifies that cause but is not an independent clause.',
        'A colon correctly introduces an explanation after an independent clause. Choice C is correct.',
      ],
      hints: [
        'A semicolon must join two independent clauses; "the protection of the world\'s oceans" is not one.',
        '"And" incorrectly suggests a second, separate item rather than identifying the cause.',
        '',
        'Without punctuation, the sentence runs "cause the protection" together confusingly.',
      ],
    },
    {
      n: 5,
      difficulty: 'medium',
      subtopic: 'Supplements',
      passage:
        'The James Webb Space Telescope—launched in December 2021 ______ observes the universe primarily in infrared light.',
      prompt: SEC_PROMPT,
      choices: ['2021,', '2021—', '2021;', '2021'],
      answer: 'B',
      explanation: [
        'The phrase "launched in December 2021" interrupts the subject ("The James Webb Space Telescope") and verb ("observes").',
        'It opens with a dash, so it must close with a matching dash.',
        'Choice B is correct.',
      ],
      hints: [
        'A supplement that begins with a dash must end with a dash, not a comma.',
        '',
        'A semicolon cannot separate a subject from its verb.',
        'The supplement must be closed with a matching dash.',
      ],
    },
    {
      n: 6,
      difficulty: 'medium',
      subtopic: 'Linking clauses',
      passage:
        'Many early films were silent ______ however, theaters often hired live musicians to accompany the images on screen.',
      prompt: SEC_PROMPT,
      choices: ['silent; however,', 'silent, however,', 'silent however,', 'silent; however'],
      answer: 'A',
      explanation: [
        '"Many early films were silent" and "theaters often hired live musicians . . ." are independent clauses.',
        'When "however" joins two independent clauses, it needs a semicolon before it and a comma after it.',
        'Choice A is correct.',
      ],
      hints: [
        '',
        'Commas alone around "however" create a comma splice.',
        'This creates a run-on sentence.',
        '"However" needs a comma after it when it begins the second clause.',
      ],
    },
    {
      n: 7,
      difficulty: 'medium',
      subtopic: 'Supplements',
      passage:
        'The poet ______ Langston Hughes was a central figure of the Harlem Renaissance, the flowering of African American art and literature in the 1920s.',
      prompt: SEC_PROMPT,
      choices: ['poet, Langston Hughes,', 'poet, Langston Hughes', 'poet: Langston Hughes', 'poet Langston Hughes'],
      answer: 'D',
      explanation: [
        'There are many poets, so the name "Langston Hughes" is essential to identifying which poet the sentence means.',
        'Essential (restrictive) information is not set off with punctuation.',
        'Choice D is correct.',
      ],
      hints: [
        'Commas would mark the name as nonessential, but it is needed to identify which poet is meant.',
        'This adds an unnecessary comma and also separates the subject from its verb.',
        'A colon cannot be used between "The poet" and the name here.',
        '',
      ],
    },
    {
      n: 8,
      difficulty: 'hard',
      subtopic: 'Linking clauses',
      passage:
        'In 1903, Maggie Lena Walker founded the St. Luke Penny Savings Bank in Richmond, Virginia ______ she became the first African American woman to charter a bank in the United States.',
      prompt: SEC_PROMPT,
      choices: [
        'Virginia, she',
        'Virginia she',
        'Virginia; in doing so, she',
        'Virginia, in doing so, she',
      ],
      answer: 'C',
      explanation: [
        'Both "Maggie Lena Walker founded . . . Virginia" and "she became the first . . ." are independent clauses.',
        'A semicolon can join them, and "in doing so" is a transitional phrase set off by a comma at the start of the second clause.',
        'Choice C is correct.',
      ],
      hints: [
        'A comma alone between two independent clauses creates a comma splice.',
        'This creates a run-on sentence.',
        '',
        'Commas around "in doing so" still leave a comma splice between the two independent clauses.',
      ],
    },
    {
      n: 9,
      difficulty: 'hard',
      subtopic: 'Items in a series',
      passage:
        'The conference featured urban planners from three coastal cities: Lagos, Nigeria ______ Lima, Peru; and Hanoi, Vietnam.',
      prompt: SEC_PROMPT,
      choices: ['Nigeria,', 'Nigeria;', 'Nigeria:', 'Nigeria'],
      answer: 'B',
      explanation: [
        'The list items ("Lagos, Nigeria," "Lima, Peru," and "Hanoi, Vietnam") already contain commas.',
        'When list items contain internal commas, semicolons separate the items, as the text already does after "Peru."',
        'Choice B is correct.',
      ],
      hints: [
        'A comma would make it unclear where one item ends and the next begins; the list already uses a semicolon after "Peru."',
        '',
        'A colon is used to introduce a list, not to separate its items.',
        'Some punctuation is needed to separate the first and second items.',
      ],
    },
    {
      n: 10,
      difficulty: 'hard',
      subtopic: 'Linking clauses',
      passage:
        'Although the ancient city of Petra in present-day Jordan is famous for its tombs and temples carved directly into rose-colored sandstone cliffs ______ archaeologists estimate that only a small fraction of the site has been excavated.',
      prompt: SEC_PROMPT,
      choices: ['cliffs, archaeologists', 'cliffs; archaeologists', 'cliffs. Archaeologists', 'cliffs: archaeologists'],
      answer: 'A',
      explanation: [
        'The sentence begins with a long dependent clause ("Although . . . cliffs") followed by an independent clause ("archaeologists estimate . . .").',
        'An introductory dependent clause is joined to the main clause with a comma.',
        'Choice A is correct.',
      ],
      hints: [
        '',
        'A semicolon must join two independent clauses, but the "Although" clause is dependent.',
        'A period would leave "Although . . . cliffs" as a sentence fragment.',
        'A colon must follow an independent clause; the "Although" clause is dependent.',
      ],
    },
  ],
};

export const formStructureAndSense: RWTopicBank = {
  domainSlug: 'standard-english-conventions',
  topicSlug: 'form-structure-and-sense',
  codePrefix: 'RW-FSS',
  questions: [
    {
      n: 1,
      difficulty: 'easy',
      subtopic: 'Subject-verb agreement',
      passage:
        "The collection of rare manuscripts housed in the university's library ______ several letters written by the eighteenth-century poet Phillis Wheatley.",
      prompt: SEC_PROMPT,
      choices: ['include', 'are including', 'includes', 'have included'],
      answer: 'C',
      explanation: [
        'The subject of the sentence is "collection," which is singular; "of rare manuscripts" is a prepositional phrase.',
        'A singular subject needs a singular verb.',
        '"Includes" is singular. Choice C is correct.',
      ],
      hints: [
        '"Include" is plural; it incorrectly agrees with "manuscripts" rather than "collection."',
        '"Are including" is plural.',
        '',
        '"Have included" is plural.',
      ],
    },
    {
      n: 2,
      difficulty: 'easy',
      subtopic: 'Verb tense',
      passage:
        'Last summer, the city council ______ a plan to plant 10,000 trees along major roads by 2030.',
      prompt: SEC_PROMPT,
      choices: ['approved', 'approves', 'will approve', 'is approving'],
      answer: 'A',
      explanation: [
        '"Last summer" indicates that the action happened in the past.',
        'The simple past tense is needed.',
        '"Approved" is the past tense. Choice A is correct.',
      ],
      hints: [
        '',
        'The present tense does not match "Last summer."',
        'The future tense does not match "Last summer."',
        'The present progressive does not match "Last summer."',
      ],
    },
    {
      n: 3,
      difficulty: 'easy',
      subtopic: 'Pronoun-antecedent agreement',
      passage:
        'The tiny frogs of the genus Brachycephalus are among the smallest vertebrates on Earth; some of ______ measure less than one centimeter long.',
      prompt: SEC_PROMPT,
      choices: ['it', 'its', "it's", 'them'],
      answer: 'D',
      explanation: [
        'The pronoun refers to "frogs," which is plural.',
        'After the preposition "of," an object pronoun is needed.',
        '"Them" is plural and an object pronoun. Choice D is correct.',
      ],
      hints: [
        '"It" is singular, but "frogs" is plural.',
        '"Its" is a singular possessive.',
        '"It\'s" means "it is."',
        '',
      ],
    },
    {
      n: 4,
      difficulty: 'medium',
      subtopic: 'Possessives',
      passage:
        'Barn swallows often return to the same breeding site each spring. The ______ nests, built from mud and lined with feathers, can be reused for several years.',
      prompt: SEC_PROMPT,
      choices: ["bird's", "birds'", 'birds', "birds's"],
      answer: 'B',
      explanation: [
        'The nests belong to the barn swallows, so a possessive is needed.',
        'The preceding sentence refers to many swallows, so the possessive must be plural.',
        'A plural noun ending in s takes only an apostrophe: "birds\'." Choice B is correct.',
      ],
      hints: [
        '"Bird\'s" is singular possessive, but the text refers to many swallows.',
        '',
        '"Birds" is plural but not possessive.',
        '"Birds\'s" is not a standard plural possessive form.',
      ],
    },
    {
      n: 5,
      difficulty: 'medium',
      subtopic: 'Modifiers',
      passage:
        'Having studied the migration patterns of humpback whales for more than a decade, ______',
      prompt: SEC_PROMPT,
      choices: [
        'marine biologist Nadia Osei identified a previously unknown feeding ground in the South Atlantic.',
        'a previously unknown feeding ground in the South Atlantic was identified by marine biologist Nadia Osei.',
        "marine biologist Nadia Osei's research identified a previously unknown feeding ground in the South Atlantic.",
        'the identification of a previously unknown feeding ground in the South Atlantic was made by marine biologist Nadia Osei.',
      ],
      answer: 'A',
      explanation: [
        'The introductory phrase "Having studied . . . for more than a decade" describes a person.',
        'The noun immediately after the comma must be the person who did the studying.',
        'Only Choice A places "marine biologist Nadia Osei" right after the modifier. Choice A is correct.',
      ],
      hints: [
        '',
        'This suggests the feeding ground studied whale migration.',
        'This suggests that Osei\'s research, not Osei, did the studying.',
        'This suggests "the identification" did the studying.',
      ],
    },
    {
      n: 6,
      difficulty: 'medium',
      subtopic: 'Subject-verb agreement',
      passage:
        'The results of the survey, which was conducted among more than 2,000 residents across four counties, ______ that most people support expanding the regional bus network.',
      prompt: SEC_PROMPT,
      choices: ['suggests', 'has suggested', 'was suggesting', 'suggest'],
      answer: 'D',
      explanation: [
        'The subject is "results," which is plural; the clause between the commas describes "survey."',
        'A plural subject requires a plural verb.',
        '"Suggest" is plural. Choice D is correct.',
      ],
      hints: [
        '"Suggests" is singular and incorrectly agrees with "survey."',
        '"Has suggested" is singular.',
        '"Was suggesting" is singular.',
        '',
      ],
    },
    {
      n: 7,
      difficulty: 'medium',
      subtopic: 'Finite and nonfinite verbs',
      passage:
        'The Rosetta Stone, discovered in 1799 by French soldiers in Egypt, ______ the same decree in three scripts: hieroglyphic, Demotic, and ancient Greek.',
      prompt: SEC_PROMPT,
      choices: ['recording', 'to record', 'records', 'having recorded'],
      answer: 'C',
      explanation: [
        'The subject "The Rosetta Stone" needs a main verb; "discovered in 1799 . . ." is a supplementary phrase.',
        'Only a finite (conjugated) verb can serve as the main verb of a sentence.',
        '"Records" is a finite verb. Choice C is correct.',
      ],
      hints: [
        '"Recording" is a nonfinite verb form; it leaves the sentence without a main verb.',
        '"To record" is an infinitive, which cannot serve as the main verb.',
        '',
        '"Having recorded" is a participle and leaves the sentence without a main verb.',
      ],
    },
    {
      n: 8,
      difficulty: 'hard',
      subtopic: 'Verb tense',
      passage:
        'Construction of the Panama Canal was an enormous undertaking. By the time the canal opened in 1914, workers ______ well over 200 million cubic yards of earth and rock.',
      prompt: SEC_PROMPT,
      choices: ['excavate', 'had excavated', 'will have excavated', 'are excavating'],
      answer: 'B',
      explanation: [
        '"By the time the canal opened in 1914" refers to a point in the past.',
        'The excavation was completed before that past point, which requires the past perfect tense.',
        '"Had excavated" is the past perfect. Choice B is correct.',
      ],
      hints: [
        'The present tense does not fit an event completed before 1914.',
        '',
        'The future perfect describes an action completed before a future point, not a past one.',
        'The present progressive does not fit a completed past action.',
      ],
    },
    {
      n: 9,
      difficulty: 'hard',
      subtopic: 'Subject-verb agreement',
      passage:
        'Among the most striking features of the ancient city of Great Zimbabwe ______ the Great Enclosure, a massive stone structure built without mortar.',
      prompt: SEC_PROMPT,
      choices: ['is', 'are', 'were', 'have been'],
      answer: 'A',
      explanation: [
        'This sentence is inverted: the subject comes after the verb. The subject is "the Great Enclosure," which is singular.',
        '"Features" is part of the prepositional phrase "Among the most striking features . . ." and is not the subject.',
        '"Is" is singular. Choice A is correct.',
      ],
      hints: [
        '',
        '"Are" is plural; it incorrectly agrees with "features."',
        '"Were" is plural.',
        '"Have been" is plural.',
      ],
    },
    {
      n: 10,
      difficulty: 'hard',
      subtopic: 'Subject-verb agreement',
      passage:
        "When the experiment produced data that contradicted every prediction, neither the lead researchers nor the lab's director ______ able to explain the unexpected results at first.",
      prompt: SEC_PROMPT,
      choices: ['were', 'are', 'have been', 'was'],
      answer: 'D',
      explanation: [
        'With "neither . . . nor," the verb agrees with the subject closer to it.',
        'The closer subject is "the lab\'s director," which is singular, and the sentence describes the past.',
        '"Was" is singular and past tense. Choice D is correct.',
      ],
      hints: [
        '"Were" agrees with "researchers," but the verb must agree with the nearer subject, "director."',
        '"Are" is plural and present tense.',
        '"Have been" is plural.',
        '',
      ],
    },
  ],
};
