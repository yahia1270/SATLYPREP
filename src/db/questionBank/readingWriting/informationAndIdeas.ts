import type { RWTopicBank } from './types.ts';

export const centralIdeasAndDetails: RWTopicBank = {
  domainSlug: 'information-and-ideas',
  topicSlug: 'central-ideas-and-details',
  codePrefix: 'RW-CID',
  questions: [
    {
      n: 1,
      difficulty: 'easy',
      passage:
        'Sea otters feed heavily on sea urchins, which in turn feed on kelp. Along stretches of the Pacific coast where otters were hunted to near extinction, urchin populations exploded and consumed entire kelp forests, leaving barren seafloor behind. Where otters have since been reintroduced, urchin numbers have fallen and kelp forests have rebounded.',
      prompt: 'Which choice best states the main idea of the text?',
      choices: [
        'Sea otters help maintain kelp forests by keeping sea urchin populations in check.',
        'Sea urchins are the primary food source for most marine mammals.',
        'Kelp forests grow fastest in places where the seafloor is barren.',
        'Sea otters were reintroduced to the Pacific coast in order to increase urchin populations.',
      ],
      answer: 'A',
      explanation: [
        'The text explains a chain: otters eat urchins, and urchins eat kelp.',
        'Without otters, urchins destroyed kelp forests; with otters back, kelp recovered.',
        'The main idea is that otters protect kelp by controlling urchins. Choice A is correct.',
      ],
      hints: [
        '',
        'The text discusses only otters eating urchins, not most marine mammals.',
        'Barren seafloor is the result of kelp loss, not a condition that helps kelp grow.',
        'Reintroducing otters decreased urchin numbers.',
      ],
    },
    {
      n: 2,
      difficulty: 'easy',
      passage:
        "The following text is from a novel. Rosa is visiting her aunt's farm.\n\nRosa had expected the farm to be quiet, but from dawn onward it was full of noise: the rooster crowing from the fence post, the clatter of milk pails, her aunt calling instructions across the yard. By noon Rosa had given up on reading the book she had brought and had joined her cousins in the barn.",
      prompt: "Based on the text, what is true about Rosa's experience at the farm?",
      choices: [
        'She found the farm even quieter than she had expected.',
        'She spent the entire morning reading alone in the barn.',
        'The farm turned out to be busier and noisier than she had anticipated.',
        'Her aunt required her to help with the milking.',
      ],
      answer: 'C',
      explanation: [
        'The text says Rosa "had expected the farm to be quiet, but" it was "full of noise."',
        'It then lists sounds of a busy morning, and Rosa abandons her book to join her cousins.',
        'The farm was busier and noisier than she expected. Choice C is correct.',
      ],
      hints: [
        'The text directly contradicts this: the farm was "full of noise."',
        'She gave up on reading and joined her cousins in the barn.',
        '',
        'Her aunt calls instructions, but nothing says Rosa was required to milk.',
      ],
    },
    {
      n: 3,
      difficulty: 'easy',
      passage:
        'Tardigrades, microscopic animals sometimes called water bears, can survive conditions that would kill most living things. When their environment dries out, they enter a state called a tun, in which they lose almost all of the water in their bodies and their metabolism slows to less than 0.01 percent of its normal rate. In this state, tardigrades can withstand extreme cold, intense radiation, and even the vacuum of space.',
      prompt: 'According to the text, what happens when tardigrades enter the tun state?',
      choices: [
        'They grow protective shells around their bodies.',
        'They migrate to wetter environments.',
        'They reproduce rapidly to replace lost individuals.',
        'They lose most of their body water and greatly slow their metabolism.',
      ],
      answer: 'D',
      explanation: [
        'The second sentence describes the tun state directly.',
        'It says tardigrades "lose almost all of the water in their bodies" and their metabolism falls to "less than 0.01 percent of its normal rate."',
        'Choice D restates these details. Choice D is correct.',
      ],
      hints: [
        'The text does not mention shells.',
        'Tardigrades enter the tun state instead of moving when their environment dries out.',
        'Reproduction is not discussed.',
        '',
      ],
    },
    {
      n: 4,
      difficulty: 'medium',
      passage:
        'Although Zora Neale Hurston is best known today as the author of the novel Their Eyes Were Watching God (1937), she was also a trained anthropologist. After studying anthropology at Barnard College with Franz Boas, she collected African American folktales, songs, and customs in Florida and elsewhere in the South, publishing much of this material in Mules and Men (1935). Scholars note that her fieldwork shaped her fiction, which is rich in the speech patterns and storytelling traditions she had recorded.',
      prompt: 'Which choice best states the main idea of the text?',
      choices: [
        'Hurston gave up anthropology entirely once she began writing novels.',
        "Hurston's work as an anthropologist was substantial and influenced her fiction.",
        'Mules and Men is considered more important than Their Eyes Were Watching God.',
        'Franz Boas was the first anthropologist to study folklore in Florida.',
      ],
      answer: 'B',
      explanation: [
        'The text begins by noting that Hurston "was also a trained anthropologist," shifting focus from her fame as a novelist.',
        'It describes her fieldwork and says that this work "shaped her fiction."',
        'The main idea is that her anthropology was significant and influenced her novels. Choice B is correct.',
      ],
      hints: [
        'The text says her fieldwork shaped her fiction; it never says she gave up anthropology.',
        '',
        'The text does not rank the two books.',
        'Boas is mentioned only as Hurston\'s teacher.',
      ],
    },
    {
      n: 5,
      difficulty: 'medium',
      passage:
        "The following text is from a novel. Jun has just been offered a job in a distant city.\n\nJun read the offer letter on the bus, then again at his desk, then a third time in the kitchen while the kettle boiled. It was everything he had worked for. And yet, glancing out the window at the familiar maple, at the neighbor's bicycle leaning where it always leaned, he found he could not quite bring himself to reply.",
      prompt: "Which choice best describes Jun's response to the job offer?",
      choices: [
        'He is indifferent to the offer because the job does not interest him.',
        'He is angry that the offer arrived later than he expected.',
        'He accepts the offer immediately and begins planning his move.',
        'He values the opportunity but feels reluctant to leave his familiar surroundings.',
      ],
      answer: 'D',
      explanation: [
        'Jun rereads the letter three times, and the text calls the job "everything he had worked for," so he values it.',
        '"And yet" introduces hesitation: looking at familiar sights, he "could not quite bring himself to reply."',
        'He is torn between the opportunity and attachment to home. Choice D is correct.',
      ],
      hints: [
        'The job is "everything he had worked for," so he is not indifferent.',
        'Nothing in the text suggests anger or lateness.',
        'He cannot bring himself to reply, so he has not accepted.',
        '',
      ],
    },
    {
      n: 6,
      difficulty: 'medium',
      passage:
        "Scientists have long sought to explain why the Moon has a much smaller iron core, relative to its size, than Earth does. The giant-impact hypothesis offers an answer: if the Moon formed from debris ejected when a Mars-sized body collided with the early Earth, most of that debris would have come from the outer, rocky layers of both bodies, while their dense iron cores merged into Earth. Computer simulations of such a collision produce a moon with roughly the iron content that is observed.",
      prompt: 'Which choice best states the main idea of the text?',
      choices: [
        "The giant-impact hypothesis can account for the Moon's relatively small iron core.",
        'The planet Mars collided with the early Earth and formed the Moon.',
        "Earth's iron core is smaller than the cores of most other planets.",
        'Computer simulations have shown that the Moon contains no iron.',
      ],
      answer: 'A',
      explanation: [
        'The text opens with a question: why is the Moon\'s iron core so small?',
        'It then explains how the giant-impact hypothesis answers it and notes that simulations match the observed iron content.',
        'The main idea is that this hypothesis explains the small core. Choice A is correct.',
      ],
      hints: [
        '',
        'The impactor was "Mars-sized," not the planet Mars.',
        "The text compares the Moon's core with Earth's, not Earth's with other planets.",
        'Simulations produce "roughly the iron content that is observed," so the Moon does contain iron.',
      ],
    },
    {
      n: 7,
      difficulty: 'medium',
      passage:
        'To test whether American crows can recognize individual human faces, researchers at the University of Washington wore a distinctive mask while trapping and banding several crows on campus. In the years that followed, crows scolded and mobbed anyone who walked through campus wearing that mask, while ignoring people wearing a different, neutral mask. Strikingly, the scolding birds included many crows that had never been trapped, suggesting that they had learned to associate the mask with danger by watching other crows.',
      prompt: 'According to the text, what did the researchers observe about crows that had never been trapped?',
      choices: [
        'They avoided the campus entirely after the trapping.',
        'They could not distinguish between the two masks.',
        'They scolded people wearing the mask associated with the trapping.',
        'They approached people wearing the neutral mask in search of food.',
      ],
      answer: 'C',
      explanation: [
        'The last sentence focuses on crows that "had never been trapped."',
        'It says the "scolding birds included many crows that had never been trapped."',
        'So those crows also scolded people wearing the dangerous mask. Choice C is correct.',
      ],
      hints: [
        'The crows stayed on campus and scolded people there.',
        'The crows scolded only people in the trapping mask, so they did distinguish the masks.',
        '',
        'The text says crows ignored people in the neutral mask; it does not mention food.',
      ],
    },
    {
      n: 8,
      difficulty: 'hard',
      passage:
        'The term "Renaissance" suggests a sudden rebirth of classical learning in fifteenth-century Italy after centuries of intellectual darkness. Many medievalists dispute this picture. They point to the "Carolingian Renaissance" of the ninth century and the "twelfth-century Renaissance," periods in which scholars copied, translated, and wrote commentaries on Greek and Roman texts. For these historians, the fifteenth century did not revive a lost tradition so much as intensify one that had never entirely disappeared.',
      prompt: 'Which choice best states the main idea of the text?',
      choices: [
        'Scholars in the fifteenth century showed less interest in classical texts than scholars in earlier centuries did.',
        'Many medievalists argue that engagement with classical learning continued through the Middle Ages rather than being suddenly reborn in the fifteenth century.',
        'The Carolingian Renaissance was more influential than the Italian Renaissance.',
        'Historians now agree that the Middle Ages were a period of intellectual darkness.',
      ],
      answer: 'B',
      explanation: [
        'The text introduces the common idea of a sudden "rebirth" and says "Many medievalists dispute this picture."',
        'They cite earlier periods of classical study and conclude the fifteenth century intensified a tradition "that had never entirely disappeared."',
        'The main idea is that classical learning was continuous. Choice B is correct.',
      ],
      hints: [
        'The fifteenth century "intensified" the tradition, so interest was not lower.',
        '',
        'The text does not rank the influence of the different periods.',
        'The medievalists reject the idea of medieval "darkness."',
      ],
    },
    {
      n: 9,
      difficulty: 'hard',
      passage:
        'The following text is from a poem. The speaker addresses an old map.\n\nYou promised rivers where the rivers ran,\nAnd named the towns as if they could not fade;\nBut half your roads now end where fields began,\nAnd half your borders time has long unmade.\nStill I unfold you, tracing every line,\nAs if the world you show were somehow mine.',
      prompt: 'Which choice best states the main idea of the text?',
      choices: [
        'The speaker is frustrated by the errors in the map and intends to discard it.',
        'The speaker relies on the map to find the way to a particular town.',
        'The speaker regrets never having visited the places that the map shows.',
        'Although the map no longer reflects the present world, the speaker continues to cherish it.',
      ],
      answer: 'D',
      explanation: [
        'Lines 1 through 4 describe how the map has become outdated: roads end in fields and borders have been "unmade."',
        'Line 5 begins with "Still": the speaker continues to unfold the map and trace "every line," a sign of affection.',
        'The poem contrasts the map\'s obsolescence with the speaker\'s attachment to it. Choice D is correct.',
      ],
      hints: [
        'The speaker keeps unfolding the map with care, not discarding it.',
        'The map is outdated, and the speaker treats it with affection rather than as a practical guide.',
        'The poem does not mention whether the speaker visited these places.',
        '',
      ],
    },
    {
      n: 10,
      difficulty: 'hard',
      passage:
        "Economists use the term \"Dutch disease\" to describe a paradox: discovering a valuable natural resource can harm other parts of a country's economy. After the Netherlands began exporting large quantities of natural gas in the 1960s, foreign buyers' demand for Dutch currency increased its value. The stronger currency made Dutch manufactured goods more expensive for buyers abroad, and the country's manufacturing sector declined even as gas revenues surged.",
      prompt: 'According to the text, how did natural gas exports contribute to the decline of Dutch manufacturing?',
      choices: [
        'By raising the value of the Dutch currency, which made Dutch manufactured goods more costly for foreign buyers',
        'By drawing large numbers of workers away from factories and into the gas industry',
        'By reducing foreign demand for Dutch currency',
        "By lowering the government's revenue from exports",
      ],
      answer: 'A',
      explanation: [
        'The text describes a sequence: gas exports increased demand for Dutch currency, raising its value.',
        'A stronger currency made manufactured goods "more expensive for buyers abroad," and manufacturing declined.',
        'Choice A states this mechanism. Choice A is correct.',
      ],
      hints: [
        '',
        'This could happen in some economies, but the text never mentions workers moving between industries.',
        'The text says demand for the currency increased, not decreased.',
        'Gas revenues "surged," so revenue did not fall.',
      ],
    },
  ],
};

export const commandOfEvidence: RWTopicBank = {
  domainSlug: 'information-and-ideas',
  topicSlug: 'command-of-evidence',
  codePrefix: 'RW-COE',
  questions: [
    {
      n: 1,
      difficulty: 'easy',
      subtopic: 'Quantitative',
      passage:
        'Average Daily Screen Time of Surveyed Teenagers\nAge 13: 4.1 hours\nAge 14: 4.6 hours\nAge 15: 5.2 hours\nAge 16: 5.9 hours\n\nA student surveyed teenagers at her school about their daily screen time. Summarizing the results, she notes that the average daily screen time ______',
      prompt: 'Which choice most effectively uses data from the table to complete the statement?',
      choices: [
        'was lowest among 16-year-olds, at 5.9 hours.',
        'was the same for every age group surveyed.',
        'increased with each successive age group, from 4.1 hours for 13-year-olds to 5.9 hours for 16-year-olds.',
        'decreased between ages 14 and 15.',
      ],
      answer: 'C',
      explanation: [
        'Read the table in order: 4.1, 4.6, 5.2, 5.9 hours.',
        'Each value is larger than the one before it.',
        'Choice C accurately describes this steady increase. Choice C is correct.',
      ],
      hints: [
        '5.9 hours is the highest value, not the lowest.',
        'The values differ for every age group.',
        '',
        'Screen time increased from 4.6 to 5.2 hours between ages 14 and 15.',
      ],
    },
    {
      n: 2,
      difficulty: 'easy',
      subtopic: 'Textual',
      passage:
        'Hummingbirds visit red flowers more often than flowers of other colors. Biologist Marisol Duarte hypothesizes that hummingbirds are attracted to the color red itself, rather than to the fact that red flowers in their habitat often happen to contain more nectar than other flowers.',
      prompt: "Which finding, if true, would most directly support Duarte's hypothesis?",
      choices: [
        'When offered artificial feeders containing identical amounts of nectar, hummingbirds visited red feeders more often than feeders of other colors.',
        'Red flowers in the hummingbirds\' habitat contain, on average, 30 percent more nectar than flowers of other colors.',
        'In regions where red flowers are rare, hummingbirds visit flowers of many different colors.',
        'Bees in the same habitat rarely visit red flowers.',
      ],
      answer: 'A',
      explanation: [
        'To support the idea that color itself attracts the birds, you need evidence that rules out nectar as the cause.',
        'In Choice A, nectar is held constant, yet hummingbirds still prefer red.',
        'That isolates color as the attracting factor. Choice A is correct.',
      ],
      hints: [
        '',
        'This supports the competing explanation that nectar, not color, attracts hummingbirds.',
        'Visiting many colors when red is rare does not show a preference for red itself.',
        'The behavior of bees says nothing about what attracts hummingbirds.',
      ],
    },
    {
      n: 3,
      difficulty: 'easy',
      subtopic: 'Quantitative',
      passage:
        'Percentage of Residents Who Use Public Transit at Least Weekly\nCity A: 42%\nCity B: 18%\nCity C: 35%\nCity D: 27%\n\nAn urban planner notes that City A, which has the most extensive subway system of the four cities, also has the highest rate of weekly public transit use.',
      prompt: "Which choice most effectively uses data from the table to support the planner's claim?",
      choices: [
        'In City B, only 18% of residents use public transit at least weekly.',
        'In City C, 35% of residents use public transit at least weekly.',
        'A higher percentage of residents use public transit weekly in City D than in City B.',
        'In City A, 42% of residents use public transit at least weekly, a higher percentage than in any of the other three cities.',
      ],
      answer: 'D',
      explanation: [
        'The claim is specifically that City A has the highest rate of weekly transit use.',
        'The table shows City A at 42%, above City C (35%), City D (27%), and City B (18%).',
        'Choice D gives City A\'s value and compares it with all the others. Choice D is correct.',
      ],
      hints: [
        'This is accurate but does not mention City A, the focus of the claim.',
        'This is accurate but does not show that City A is the highest.',
        'This comparison does not involve City A.',
        '',
      ],
    },
    {
      n: 4,
      difficulty: 'medium',
      subtopic: 'Textual',
      passage:
        'Populations of a frog species in a mountain region have declined sharply over the past two decades. Some researchers claim that the decline is caused primarily by chytridiomycosis, a fungal disease, rather than by habitat loss.',
      prompt: "Which finding, if true, would most directly weaken the researchers' claim?",
      choices: [
        'Many of the frogs examined in the region carried the fungus that causes chytridiomycosis.',
        'Frog populations declined just as sharply in parts of the region where the fungus was absent as in parts where it was present.',
        'The fungus has been linked to amphibian declines on several continents.',
        'The frogs\' habitat in the region has remained largely unchanged during the period of decline.',
      ],
      answer: 'B',
      explanation: [
        'If the fungus were the primary cause, declines should be worse where the fungus is present.',
        'Choice B says declines were equally sharp where the fungus was absent, so something other than the fungus must be driving them.',
        'This directly weakens the claim. Choice B is correct.',
      ],
      hints: [
        'Finding the fungus in many frogs is consistent with the claim and would tend to support it.',
        '',
        'Declines elsewhere linked to the fungus would, if anything, support the claim.',
        'Unchanged habitat would rule out habitat loss, strengthening the claim.',
      ],
    },
    {
      n: 5,
      difficulty: 'medium',
      subtopic: 'Quantitative',
      passage:
        'Average Corn Yield (bushels per acre)\nYear 1: without cover crops 150; with cover crops 148\nYear 2: without cover crops 152; with cover crops 158\nYear 3: without cover crops 149; with cover crops 165\n\nAgricultural researchers planted cover crops, such as clover and rye, between corn seasons on some fields and left other fields bare. They concluded that the benefits of cover crops for corn yield grow over time.',
      prompt: "Which choice most effectively uses data from the table to support the researchers' conclusion?",
      choices: [
        'In Year 1, fields with cover crops yielded slightly less corn than fields without them.',
        'Fields without cover crops produced between 149 and 152 bushels per acre in every year.',
        'The yield advantage of fields with cover crops grew from Year 1 to Year 3, reaching 16 bushels per acre in Year 3.',
        'Fields with cover crops had their highest yield in Year 2.',
      ],
      answer: 'C',
      explanation: [
        'To show the benefit "grows over time," compare the gap between the two kinds of fields each year.',
        'The gap goes from 148 - 150 = -2 in Year 1, to 158 - 152 = +6 in Year 2, to 165 - 149 = +16 in Year 3.',
        'Choice C describes this widening advantage. Choice C is correct.',
      ],
      hints: [
        'This is accurate, but on its own it shows no benefit at all, let alone a growing one.',
        'This describes only the fields without cover crops.',
        '',
        'The cover-crop fields had their highest yield (165) in Year 3, not Year 2.',
      ],
    },
    {
      n: 6,
      difficulty: 'medium',
      subtopic: 'Textual',
      passage:
        'In Elena Varga\'s novel The Long Harvest, the character Arturo is portrayed as someone who values tradition even when it is inconvenient.',
      prompt: 'Which quotation from The Long Harvest most effectively illustrates the claim?',
      choices: [
        '"Though the new machines could finish the harvest in half the time, Arturo insisted on cutting the wheat by hand, as his father and grandfather had."',
        '"Arturo was always the first in the village to try a new recipe, and he delighted in surprising his neighbors."',
        '"Arturo rarely spoke at dinner, preferring to listen while his sisters argued about the weather."',
        '"After a poor season, Arturo sold the family\'s oldest plow to help pay for a tractor."',
      ],
      answer: 'A',
      explanation: [
        'The claim has two parts: Arturo values tradition, and he does so even when it is inconvenient.',
        'In Choice A, he rejects faster machines to harvest by hand "as his father and grandfather had."',
        'That shows tradition chosen over convenience. Choice A is correct.',
      ],
      hints: [
        '',
        'Trying new recipes shows enthusiasm for novelty, not tradition.',
        'His quietness at dinner is unrelated to valuing tradition.',
        'Selling the old plow for a tractor suggests he favors modern convenience.',
      ],
    },
    {
      n: 7,
      difficulty: 'medium',
      subtopic: 'Quantitative',
      passage:
        'Primary Reason Students Visit the School Library\nStudying: 46%\nBorrowing books: 28%\nUsing computers: 17%\nAttending events: 9%\n\nThe school librarian argues that, given limited funds, the library should prioritize expanding its quiet study spaces over increasing its event programming.',
      prompt: "Which choice most effectively uses data from the table to support the librarian's argument?",
      choices: [
        '28% of students visit the library primarily to borrow books.',
        '17% of students visit the library primarily to use computers.',
        'More students visit the library primarily to borrow books than to use computers.',
        '46% of students visit the library primarily to study, whereas only 9% visit primarily to attend events.',
      ],
      answer: 'D',
      explanation: [
        'The argument compares two priorities: study spaces vs. event programming.',
        'Support would show that studying is a far more common reason to visit than events.',
        'Choice D gives exactly this comparison (46% vs. 9%). Choice D is correct.',
      ],
      hints: [
        'Borrowing books is not one of the two priorities being compared.',
        'Using computers is not one of the two priorities being compared.',
        'This comparison does not involve studying or events.',
        '',
      ],
    },
    {
      n: 8,
      difficulty: 'hard',
      subtopic: 'Textual',
      passage:
        'Archaeologists studying a coastal settlement occupied for several thousand years found that, at a certain point, its inhabitants built low rock walls along the shoreline, creating terraces in the intertidal zone. Anthropologist Ruth Callahan hypothesizes that the inhabitants built these terraces to actively cultivate clams, rather than simply harvesting whatever wild clams were available.',
      prompt: "Which finding, if true, would most directly support Callahan's hypothesis?",
      choices: [
        'Clam shells were found in every layer of the settlement\'s refuse heaps, from the oldest to the most recent.',
        'Clam shells from layers deposited after the walls were built are larger and more numerous than shells from earlier layers, and local ocean conditions remained stable throughout the period.',
        'Inhabitants of neighboring settlements without rock walls also ate clams regularly.',
        'Rock walls of similar construction were built elsewhere in the region for defense against raids.',
      ],
      answer: 'B',
      explanation: [
        'Support would link the walls to improved clam production while ruling out other explanations.',
        'Choice B shows clams became larger and more abundant after the walls were built, and stable ocean conditions rule out a natural cause.',
        'This suggests the terraces boosted clam growth, consistent with cultivation. Choice B is correct.',
      ],
      hints: [
        'Eating clams throughout the period does not show a change linked to the walls.',
        '',
        'Clam eating without walls elsewhere does not show the walls were used for cultivation.',
        'This suggests an alternative, defensive purpose for such walls and would weaken the hypothesis.',
      ],
    },
    {
      n: 9,
      difficulty: 'hard',
      subtopic: 'Quantitative',
      passage:
        'Bird Species Observed in Four Restored Wetlands\nWetland 1: restored 3 years ago; 12 species\nWetland 2: restored 9 years ago; 24 species\nWetland 3: restored 16 years ago; 31 species\nWetland 4: restored 25 years ago; 32 species\n\nEcologists hypothesize that the number of bird species in a restored wetland increases with time since restoration, but only for about 15 years, after which the number levels off.',
      prompt: 'Which choice most effectively uses data from the table to support the hypothesis?',
      choices: [
        'Wetland 1, restored most recently, had the fewest bird species, 12.',
        'Wetland 4, restored the longest ago, had the most bird species, 32.',
        'The number of species rose by 19 between Wetland 1 (3 years) and Wetland 3 (16 years) but by only 1 between Wetland 3 and Wetland 4 (25 years).',
        'Wetland 2 had twice as many bird species as Wetland 1.',
      ],
      answer: 'C',
      explanation: [
        'The hypothesis has two parts: species increase for about 15 years, then level off.',
        'From 3 to 16 years, species rose from 12 to 31 (an increase of 19); from 16 to 25 years, they rose only from 31 to 32 (an increase of 1).',
        'Only Choice C addresses both the increase and the leveling off. Choice C is correct.',
      ],
      hints: [
        'This shows an early low count but says nothing about leveling off.',
        'This alone could suggest continuous growth; it does not show leveling off.',
        '',
        'This shows early growth only, not the plateau after about 15 years.',
      ],
    },
    {
      n: 10,
      difficulty: 'hard',
      subtopic: 'Textual',
      passage:
        'A richly illustrated medieval manuscript of sermons has traditionally been described as the product of a single monastery workshop, copied by a small team of scribes over just a few years. Some historians, however, have begun to question this account.',
      prompt: 'Which finding, if true, would most directly weaken the traditional account of the manuscript?',
      choices: [
        "Analysis of the parchment shows that it came from animals raised in two regions hundreds of miles apart, and the handwriting shifts between styles that were typically used several decades apart.",
        'The ink used in the manuscript was common in many monasteries during the period.',
        "The manuscript includes an illustration of the founder of the monastery traditionally credited with producing it.",
        'Many other copies of the same sermons were produced during the period.',
      ],
      answer: 'A',
      explanation: [
        'The traditional account claims one workshop and a short span of time.',
        'Choice A suggests materials from two distant regions and handwriting styles separated by decades, which challenges both parts of the account.',
        'This most directly weakens the traditional view. Choice A is correct.',
      ],
      hints: [
        '',
        'Common ink is consistent with production at any one monastery.',
        'An illustration of that monastery\'s founder would, if anything, support the traditional account.',
        'Other copies of the sermons say nothing about where or when this manuscript was produced.',
      ],
    },
  ],
};

const INF_PROMPT = 'Which choice most logically completes the text?';

export const inferences: RWTopicBank = {
  domainSlug: 'information-and-ideas',
  topicSlug: 'inferences',
  codePrefix: 'RW-INF',
  questions: [
    {
      n: 1,
      difficulty: 'easy',
      passage:
        'Plants need sunlight to carry out photosynthesis. In a dense rainforest, the tall canopy trees absorb most of the sunlight before it reaches the ground. It is therefore likely that plants growing on the forest floor ______',
      prompt: INF_PROMPT,
      choices: [
        'receive more sunlight than the canopy trees do.',
        'are adapted to carry out photosynthesis in low light.',
        'do not carry out photosynthesis at all.',
        'grow taller than the canopy trees.',
      ],
      answer: 'B',
      explanation: [
        'Plants need sunlight, but little sunlight reaches the forest floor.',
        'Plants that survive there must be able to make use of the small amount of light available.',
        'Choice B is the logical conclusion. Choice B is correct.',
      ],
      hints: [
        'The text says canopy trees absorb most of the sunlight first.',
        '',
        'The text states that plants need sunlight for photosynthesis; nothing suggests these plants skip it.',
        'They are on the forest floor, below the canopy.',
      ],
    },
    {
      n: 2,
      difficulty: 'easy',
      passage:
        'A bakery owner noticed that her bread sales rose sharply every Saturday. Checking her records, she found that a farmers market opens across the street every Saturday morning, drawing large crowds to the neighborhood. The owner concluded that ______',
      prompt: INF_PROMPT,
      choices: [
        'customers prefer the bread sold at the farmers market to her own.',
        'the bakery should close on Saturdays.',
        'bread sales would rise even further if the farmers market closed.',
        'the crowds drawn by the farmers market likely contribute to her Saturday increase in sales.',
      ],
      answer: 'D',
      explanation: [
        'Sales rise on Saturdays, and Saturdays are when the market draws large crowds nearby.',
        'The connection suggests that market visitors are also buying bread at the bakery.',
        'Choice D is the logical conclusion. Choice D is correct.',
      ],
      hints: [
        'Nothing suggests the market sells bread, and her sales go up rather than down.',
        'Closing on her best sales day would be illogical.',
        'The evidence suggests the market helps her sales, so closing it would likely lower them.',
        '',
      ],
    },
    {
      n: 3,
      difficulty: 'easy',
      passage:
        "Mercury is the planet closest to the Sun, and Venus is the second closest. Nevertheless, Venus, not Mercury, has the hottest surface of any planet in the solar system, because Venus's thick carbon dioxide atmosphere traps heat. This suggests that ______",
      prompt: INF_PROMPT,
      choices: [
        "a planet's surface temperature depends on factors other than its distance from the Sun.",
        'Mercury has a thicker atmosphere than Venus does.',
        'Earth would be hotter if it were farther from the Sun.',
        "distance from the Sun has no effect on a planet's temperature.",
      ],
      answer: 'A',
      explanation: [
        'Venus is farther from the Sun than Mercury, yet it is hotter.',
        'The text explains that Venus\'s atmosphere traps heat, so something besides distance matters.',
        'Choice A is the logical conclusion. Choice A is correct.',
      ],
      hints: [
        '',
        'The text credits Venus\'s thick atmosphere for its heat, which implies Mercury\'s atmosphere does not trap heat as well.',
        'Nothing in the text supports this; it contradicts the general role of distance.',
        'This goes too far; the text shows only that distance is not the sole factor.',
      ],
    },
    {
      n: 4,
      difficulty: 'medium',
      passage:
        'Archaeologists excavating an ancient village found dozens of stone blades made from obsidian, a volcanic glass. The nearest source of obsidian is a volcano more than 300 kilometers away, and there is no evidence that the villagers themselves traveled such distances. These findings suggest that ______',
      prompt: INF_PROMPT,
      choices: [
        'the villagers made the blades from stone found near the village.',
        'the volcano was much closer to the village in ancient times.',
        'the villagers likely obtained obsidian through trade with other groups.',
        'obsidian was common in the area surrounding the village.',
      ],
      answer: 'C',
      explanation: [
        'The obsidian came from a source more than 300 kilometers away.',
        'The villagers likely did not travel there themselves, so the obsidian must have reached them some other way.',
        'Trade with other groups is the logical explanation. Choice C is correct.',
      ],
      hints: [
        'The blades are made of obsidian, whose nearest source is far away.',
        'Volcanoes do not move hundreds of kilometers, and nothing in the text suggests this.',
        '',
        'The text says the nearest source is more than 300 kilometers away.',
      ],
    },
    {
      n: 5,
      difficulty: 'medium',
      passage:
        'In a study, students who took lecture notes by hand performed better on conceptual questions than students who typed notes on laptops, even though the laptop users recorded more words. The researchers observed that laptop users tended to transcribe lectures nearly word for word, whereas students writing by hand, unable to keep up, summarized ideas in their own words. The researchers therefore suggest that ______',
      prompt: INF_PROMPT,
      choices: [
        'the process of restating material in one\'s own words may help students understand it more deeply.',
        'recording a larger number of words leads to better conceptual understanding.',
        'laptops should be banned from all classrooms.',
        'students who wrote by hand recorded more words than laptop users did.',
      ],
      answer: 'A',
      explanation: [
        'Handwriters recorded fewer words but understood concepts better.',
        'The key difference was that handwriters summarized ideas "in their own words," while laptop users transcribed.',
        'The logical inference is that rephrasing aids understanding. Choice A is correct.',
      ],
      hints: [
        '',
        'Laptop users recorded more words but performed worse, so this contradicts the findings.',
        'This policy recommendation goes far beyond what the study shows.',
        'The text says laptop users recorded more words.',
      ],
    },
    {
      n: 6,
      difficulty: 'medium',
      passage:
        'Each fall, millions of monarch butterflies migrate thousands of kilometers to the same forests in central Mexico. The butterflies that make this journey are several generations removed from those that left Mexico the previous spring, so no individual monarch has ever made the trip before. Researchers therefore conclude that ______',
      prompt: INF_PROMPT,
      choices: [
        'monarchs learn the route by following older butterflies that have made the trip before.',
        'the migration route changes significantly from year to year.',
        'most monarchs fail to reach the forests in Mexico.',
        'the ability to navigate to the forests must be inherited rather than learned from experienced individuals.',
      ],
      answer: 'D',
      explanation: [
        'No migrating monarch has made the trip before, so there are no experienced butterflies to learn from.',
        'Yet they still find the same forests every year.',
        'Their navigation ability must therefore be inherited. Choice D is correct.',
      ],
      hints: [
        'The text states that no individual monarch has made the trip before, so there are no experienced guides.',
        'They return to "the same forests," which suggests the route is consistent.',
        'The text does not discuss migration success rates.',
        '',
      ],
    },
    {
      n: 7,
      difficulty: 'medium',
      passage:
        'A museum curator found that visitors spent an average of 27 seconds looking at each painting in a gallery. After benches were placed in front of six of the paintings, visitors spent an average of 1 minute 40 seconds at those six paintings, while the time spent at paintings without benches did not change. The curator concluded that ______',
      prompt: INF_PROMPT,
      choices: [
        'visitors judged the six paintings with benches to be the most artistically significant in the gallery.',
        'providing seating likely encouraged visitors to spend more time looking at paintings.',
        'adding benches reduced the total number of people who visited the gallery.',
        'the paintings without benches were less valuable than those with benches.',
      ],
      answer: 'B',
      explanation: [
        'Viewing time rose sharply only at paintings that received benches; it did not change elsewhere.',
        'The only difference between the two groups of paintings was the presence of benches.',
        'The logical conclusion is that seating increased viewing time. Choice B is correct.',
      ],
      hints: [
        'The text gives no information about visitors\' artistic judgments; the change followed the benches.',
        '',
        'The text does not mention the total number of visitors.',
        'The text says nothing about the paintings\' value.',
      ],
    },
    {
      n: 8,
      difficulty: 'hard',
      passage:
        'Lichens are composite organisms made up of a fungus and a photosynthetic partner, usually an alga. For more than a century, biologists described each lichen as a partnership of exactly two species. In 2016, however, researchers studying two lichens long thought to be distinct species found that both contained the same fungus and the same alga. The lichen that looked different also contained a previously overlooked yeast, whose abundance corresponded to the two lichens\' differing traits. This finding suggests that ______',
      prompt: INF_PROMPT,
      choices: [
        'every lichen species consists of exactly three partner organisms.',
        "the alga is solely responsible for a lichen's appearance.",
        "the traditional two-partner model may overlook organisms that contribute to a lichen's characteristics.",
        'the two lichens studied are actually a single species with no meaningful differences.',
      ],
      answer: 'C',
      explanation: [
        'The traditional view held that each lichen is exactly two species.',
        'The 2016 study found a third organism, a yeast, that corresponded with the lichens\' differing traits.',
        'This suggests the two-partner model can miss organisms that shape lichens. Choice C is correct.',
      ],
      hints: [
        'This overgeneralizes from a study of two lichens to every lichen species.',
        'Both lichens had the same alga, so the alga cannot explain their differences.',
        '',
        'The lichens had different traits linked to the yeast, so they do differ meaningfully.',
      ],
    },
    {
      n: 9,
      difficulty: 'hard',
      passage:
        'Ancient Roman marine structures, such as harbor walls, have survived for roughly two thousand years in seawater, while many modern concrete structures exposed to seawater deteriorate within decades. Researchers found that seawater seeping through Roman concrete reacts with the volcanic ash in the mix, slowly growing interlocking mineral crystals that strengthen the material. Modern concrete, by contrast, is designed to be chemically inert once it hardens. These findings imply that ______',
      prompt: INF_PROMPT,
      choices: [
        "a material's ability to react chemically with its environment can, in some cases, contribute to its durability.",
        'modern concrete contains no volcanic ash of any kind.',
        'Roman engineers fully understood the chemical reactions that strengthened their concrete.',
        'seawater weakens every type of concrete over time.',
      ],
      answer: 'A',
      explanation: [
        'Roman concrete reacts with seawater and gets stronger; modern concrete is designed to be inert and often deteriorates.',
        'So, in this case, the capacity to react with the environment was an advantage.',
        'Choice A states this implication. Choice A is correct.',
      ],
      hints: [
        '',
        'The text says modern concrete is designed to be inert, not that it lacks all volcanic ash.',
        'The text describes the chemistry discovered by modern researchers, not what Roman engineers understood.',
        'Roman concrete is strengthened by seawater, so this is contradicted.',
      ],
    },
    {
      n: 10,
      difficulty: 'hard',
      passage:
        'Medieval European world maps known as mappae mundi often placed Jerusalem at the center and included biblical scenes and legendary creatures alongside real cities and rivers. Modern viewers sometimes dismiss these maps as simply inaccurate. Historians note, however, that the mapmakers had access to more precise geographic information, such as written itineraries used by travelers, which they chose not to incorporate. This suggests that ______',
      prompt: INF_PROMPT,
      choices: [
        "the mapmakers were unaware of travelers' itineraries.",
        'the primary goal of the mapmakers was likely not precise navigation but the presentation of a religious and historical worldview.',
        'medieval travelers relied on mappae mundi to plan their journeys.',
        'Jerusalem was the largest city in the medieval world.',
      ],
      answer: 'B',
      explanation: [
        'The maps featured Jerusalem at the center along with biblical scenes and legendary creatures.',
        'The mapmakers had more precise information but "chose not to incorporate" it, so accuracy was not their main aim.',
        'The maps were likely meant to present a worldview rather than to guide travel. Choice B is correct.',
      ],
      hints: [
        'The text says the mapmakers had access to the itineraries and chose not to use them.',
        '',
        'Travelers used itineraries, which suggests the maps were not their navigation tools.',
        "Jerusalem's central placement reflects its religious importance; the text says nothing about its size.",
      ],
    },
  ],
};
