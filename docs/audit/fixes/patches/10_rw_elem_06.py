# Batch 10-06: elementary Form/Structure/Sense items and one Inference item rewritten at SAT level.
P = {}
W = 'Elementary-level item (one short everyday sentence, one-word hints) rewritten at Digital SAT level with an academic context, an intervening phrase or context clue, a full explanation and specific hints.'
def F(code, passage, choices, key, body, hints, difficulty='easy', prompt=None):
    rwset(CUR, P, code, passage, choices, key, body, hints, difficulty=difficulty, prompt=prompt, why=W)

F('RW-FSS-025',
  'Every morning during the harvest season, the head baker at the century-old bakery ______ the wood-fired ovens two hours before sunrise so that the bricks reach baking temperature by six o’clock.',
  ['lights', 'had lit', 'lit', 'will have lit'], 'A',
  '"Every morning" signals a habitual action, and the rest of the sentence is in the present tense ("so that the bricks reach"). The simple present "lights" (choice A) fits. "Had lit" and "lit" place the action in the past, and "will have lit" places it in the future; none matches the present-tense routine the sentence describes.',
  {'B': '"Had lit" describes an action completed before another past event, but the sentence describes a present routine.', 'C': '"Lit" is past tense, but "reach" shows the routine is described in the present.', 'D': '"Will have lit" places the action in the future, but the sentence describes a present routine.'})
F('RW-FSS-026',
  'After months of fieldwork in the Florida Keys, the graduate students presented ______ findings on coral bleaching to a panel of marine scientists at the regional conference.',
  ['its', 'their', 'they’re', 'his'], 'B',
  'The findings belong to "the graduate students," a plural noun, so the blank needs the plural possessive pronoun "their" (choice B). "Its" and "his" are singular, and "they’re" is a contraction of "they are."',
  {'A': '"Its" is singular, but it refers to "the graduate students," which is plural.', 'C': '"They’re" means "they are," which does not make sense before "findings."', 'D': '"His" is singular and refers to one person, but the findings belong to several students.'})
F('RW-FSS-027',
  'The team of researchers studying the volcano’s eruption history ______ on the island for three months each year, collecting rock samples from lava flows of different ages.',
  ['have stayed', 'stay', 'are staying', 'stays'], 'D',
  'The subject is "The team," a singular collective noun; "of researchers studying the volcano’s eruption history" describes it. A singular subject needs a singular verb, and "each year" calls for the simple present, so "stays" (choice D) is correct. "Have stayed," "stay," and "are staying" are plural forms that agree with "researchers" rather than with the subject.',
  {'A': '"Have stayed" is plural, but the subject, "The team," is singular.', 'B': '"Stay" agrees with "researchers," but the subject is "The team," which is singular.', 'C': '"Are staying" is plural, but the subject, "The team," is singular.'}, difficulty='medium')
F('RW-FSS-028',
  'In the summer of 1869, the geologist John Wesley Powell and a crew of nine men ______ down the Green and Colorado Rivers, becoming the first known expedition to pass through the Grand Canyon by boat.',
  ['will travel', 'travels', 'has traveled', 'traveled'], 'D',
  'The phrase "In the summer of 1869" places the action at a specific time in the past, so the simple past "traveled" (choice D) is correct. "Will travel" is future, and "travels" is present. "Has traveled" (present perfect) is not used with a specific past time such as "1869"; it also does not agree with the plural subject "Powell and a crew."',
  {'A': '"Will travel" is future tense, but the trip took place in 1869.', 'B': '"Travels" is present tense and singular; the trip happened in 1869, and the subject is plural.', 'C': 'The present perfect is not used with a specific past time such as "In the summer of 1869."'})
F('RW-FSS-029',
  'After the championship match, all eleven starting ______ uniforms were donated to a museum exhibit on the history of women’s soccer, along with the team’s trophy.',
  ['player’s', 'players’', 'players’s', 'players'], 'B',
  'The uniforms belong to "all eleven starting" players, so the blank needs a plural possessive noun: "players’" (choice B). "Player’s" is singular possessive, which conflicts with "all eleven." "Players" has no apostrophe and shows no possession, and "players’s" is not a standard form.',
  {'A': '"Player’s" is singular possessive, but the uniforms belong to eleven players.', 'C': '"Players’s" is not standard; a plural noun ending in -s takes only an apostrophe.', 'D': '"Players" has no apostrophe, so it cannot show that the uniforms belong to them.'})
F('RW-FSS-030',
  'Sprinting down the pier to catch the last ferry of the evening, ______',
  ['the marine biologist dropped the notebook containing a week of field observations.',
   'the notebook containing a week of field observations was dropped by the marine biologist.',
   'the ferry left before the marine biologist could board it with her notebook.',
   'a notebook containing a week of field observations fell from the marine biologist’s bag.'], 'A',
  'The sentence opens with the modifier "Sprinting down the pier to catch the last ferry of the evening." A modifier like this must be followed immediately by the person or thing doing the action. The marine biologist is the one sprinting, so "the marine biologist" must come right after the comma, as in choice A. Choices B and D make the notebook the sprinter, and choice C makes the ferry the sprinter.',
  {'B': 'This places "the notebook" right after the modifier, so it says the notebook was sprinting down the pier.', 'C': 'This places "the ferry" right after the modifier, so it says the ferry was sprinting to catch itself.', 'D': 'This places "a notebook" right after the modifier, so it says the notebook was sprinting.'},
  difficulty='medium')
F('RW-FSS-031',
  'Everyone in the orchestra’s string and wind sections ______ black for evening concerts so that the audience’s attention stays on the music rather than on the performers.',
  ['wears', 'have worn', 'are wearing', 'wear'], 'A',
  'The subject is "Everyone," an indefinite pronoun that is always singular; "in the orchestra’s string and wind sections" describes it. A singular subject needs a singular verb, so "wears" (choice A) is correct. "Have worn," "are wearing," and "wear" are plural forms that agree with "sections" rather than with the subject.',
  {'B': '"Have worn" is plural, but "Everyone" is singular.', 'C': '"Are wearing" is plural, but "Everyone" is singular.', 'D': '"Wear" agrees with "sections," but the subject, "Everyone," is singular.'})
F('RW-FSS-032',
  'By the time a rescue ship finally reached Elephant Island in August 1916, the twenty-two members of Ernest Shackleton’s expedition ______ on the island’s rocky shore for more than four months.',
  ['had survived', 'have survived', 'will survive', 'survive'], 'A',
  '"By the time a rescue ship finally reached Elephant Island in August 1916" sets up a past moment, and the men’s survival took place before that moment. An action completed before another past event calls for the past perfect, "had survived" (choice A). "Have survived" connects the action to the present, "will survive" is future, and "survive" is present; none fits events that ended in 1916.',
  {'B': '"Have survived" links the action to the present, but the events ended in 1916.', 'C': '"Will survive" is future tense, but the rescue happened in 1916.', 'D': '"Survive" is present tense, but the sentence describes events completed in 1916.'},
  difficulty='medium')
F('RW-FSS-033',
  'For the class experiment, the students each brought ______ own soil samples from home so that the class could compare acidity levels in gardens across different neighborhoods.',
  ['their', 'there', 'they’re', 'its'], 'A',
  'The soil samples belong to "the students," so the blank needs the plural possessive pronoun "their" (choice A). "There" refers to a place, "they’re" means "they are," and "its" is singular and would not refer to the students.',
  {'B': '"There" refers to a place; it cannot show that the samples belong to the students.', 'C': '"They’re" means "they are," which does not make sense before "own soil samples."', 'D': '"Its" is singular, but the samples belong to the students, a plural noun.'})
F('RW-FSS-034',
  'The news about the newly identified species of glass frog, which researchers found in a single cloud-forest valley in Ecuador, ______ spreading quickly among herpetologists who study amphibian decline.',
  ['are', 'were', 'have been', 'is'], 'D',
  'The subject is "The news," which is singular even though it ends in -s. The phrases "about the newly identified species of glass frog" and "which researchers found in a single cloud-forest valley in Ecuador" describe it. A singular subject needs a singular verb, so "is" (choice D) is correct. "Are," "were," and "have been" are plural forms.',
  {'A': '"Are" is plural, but "news" is a singular noun.', 'B': '"Were" is plural, but "news" is a singular noun.', 'C': '"Have been" is plural, but "news" is a singular noun.'})
F('RW-FSS-035',
  'Next year, the university ______ a new marine science laboratory on the coast, allowing students to study tide-pool organisms just a few meters from their classroom.',
  ['had opened', 'opened', 'will open', 'has opened'], 'C',
  'The phrase "Next year" places the opening in the future, so the future tense "will open" (choice C) is correct. "Had opened," "opened," and "has opened" all describe actions that have already happened, which conflicts with "Next year."',
  {'A': '"Had opened" describes a completed past action, which conflicts with "Next year."', 'B': '"Opened" is past tense, but the opening will happen next year.', 'D': '"Has opened" describes something already done, which conflicts with "Next year."'})
F('RW-FSS-036',
  'The ______ drawings of the night sky, collected over twenty years by an astronomy outreach program for elementary schools, were displayed at the planetarium’s anniversary celebration.',
  ['childrens’', 'children’s', 'childrens', 'children'], 'B',
  '"Children" is already plural, so its possessive is formed by adding an apostrophe and -s: "children’s" (choice B). "Childrens’" and "childrens" are not standard English words, and "children" without an apostrophe does not show that the drawings belong to the children.',
  {'A': '"Childrens’" is not standard; "children" is already plural, so the possessive is "children’s."', 'C': '"Childrens" is not a standard English word.', 'D': '"Children" without an apostrophe does not show possession.'})
F('RW-FSS-037',
  'The group of hikers, guided by two park rangers, ______ planning to reach the summit of Mount Rainier before the afternoon storms arrive.',
  ['have been', 'were', 'is', 'are'], 'C',
  'The subject is "The group," a singular collective noun; "of hikers" describes it, and "guided by two park rangers" is set off by commas. A singular subject needs a singular verb, and "arrive" shows the sentence is in the present, so "is" (choice C) is correct. "Have been," "were," and "are" are plural forms that agree with "hikers" or "rangers" rather than with the subject.',
  {'A': '"Have been" is plural, but the subject, "The group," is singular.', 'B': '"Were" is plural and past tense, but the subject is singular and the sentence is in the present.', 'D': '"Are" agrees with "hikers," but the subject, "The group," is singular.'})
F('RW-FSS-038',
  'Since she was six years old, the violinist ______ for at least two hours every day, a habit she credits for the technical precision that critics praise in her recordings.',
  ['practiced', 'practices', 'has practiced', 'will practice'], 'C',
  'The phrase "Since she was six years old" describes an action that began in the past and continues into the present. That calls for the present perfect, "has practiced" (choice C). The simple past "practiced" suggests the habit has ended, the simple present "practices" does not connect the habit to its starting point, and "will practice" is future.',
  {'A': '"Practiced" suggests the habit is over, but "Since she was six" and "credits" show it continues now.', 'B': '"Practices" does not work with "Since she was six years old," which requires the present perfect.', 'D': '"Will practice" is future, but the habit began when she was six.'})
F('RW-FSS-039',
  'As the young guide dog grew, the trainer adjusted the ______ harness every few weeks so that it would continue to fit comfortably during long training walks.',
  ['puppies’s', 'puppy’s', 'puppys’', 'puppies'], 'B',
  'The harness belongs to one dog ("the young guide dog"), so the blank needs the singular possessive "puppy’s" (choice B). "Puppies’s" and "puppys’" are not standard forms, and "puppies" is a plain plural that shows no possession.',
  {'A': '"Puppies’s" is not a standard possessive form.', 'C': '"Puppys’" is not standard; the plural of "puppy" is "puppies."', 'D': '"Puppies" is plural and has no apostrophe, so it cannot show that the harness belongs to one dog.'})
F('RW-INF-004',
  'The fennec fox, which lives in the Sahara, has ears up to fifteen centimeters long, enormous relative to its small body. Blood vessels running close to the surface of the ears release heat into the surrounding air, and the ears’ large surface area increases the amount of heat that can be shed. The Arctic fox, by contrast, has small, rounded ears. These differences suggest that ear size in foxes ______',
  ['is related to the temperatures of the environments in which different species live.',
   'depends mainly on how well each species must hear prey moving under the ground.',
   'tends to be larger in species that must conserve heat during long, cold nights.',
   'has little effect on how much heat a fox is able to release into the air.'], 'A',
  'The text explains that large ears help release heat and contrasts the large-eared fennec fox of the Sahara with the small-eared Arctic fox. The logical conclusion is that ear size relates to the temperature of each species’ environment, as in choice A. Choice B introduces hearing, which the text never discusses. Choice C reverses the relationship: large ears shed heat, so they would not help conserve it. Choice D contradicts the text’s explanation of how ears release heat.',
  {'B': 'The text discusses ears as a way to release heat; it never mentions hearing prey.', 'C': 'Large ears release heat, so they would be a disadvantage, not an advantage, for conserving heat.', 'D': 'The text says the ears’ large surface area increases the amount of heat that can be shed.'},
  difficulty='medium', prompt='Which choice most logically completes the text?')
