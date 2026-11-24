import type { RWTopicBank } from './types.ts';

const WIC_PROMPT = 'Which choice completes the text with the most logical and precise word or phrase?';

export const wordsInContext: RWTopicBank = {
  domainSlug: 'craft-and-structure',
  topicSlug: 'words-in-context',
  codePrefix: 'RW-WIC',
  questions: [
    {
      n: 1,
      difficulty: 'easy',
      passage:
        'Although many visitors assume the desert is lifeless, ecologist Ana Rivera notes that it is ______ with activity after sunset, when nocturnal animals such as kangaroo rats and kit foxes emerge to feed.',
      prompt: WIC_PROMPT,
      choices: ['empty', 'teeming', 'finished', 'satisfied'],
      answer: 'B',
      explanation: [
        'The word "Although" signals a contrast with the assumption that the desert is "lifeless."',
        'The rest of the sentence describes many animals emerging to feed, so the blank must mean "full of" or "crowded with" life.',
        '"Teeming" means swarming or abundantly filled, which matches that context. Choice B is correct.',
      ],
      hints: [
        '"Empty" agrees with the visitors\' mistaken assumption instead of contrasting with it.',
        '',
        '"Finished with activity" would mean the activity has ended, but the text says animals emerge after sunset.',
        '"Satisfied with activity" describes a feeling, which does not fit a description of a place.',
      ],
    },
    {
      n: 2,
      difficulty: 'easy',
      passage:
        "The architect's design for the library was intentionally ______: rather than ornate columns and carvings, it featured plain concrete walls and simple rectangular windows.",
      prompt: WIC_PROMPT,
      choices: ['elaborate', 'temporary', 'chaotic', 'austere'],
      answer: 'D',
      explanation: [
        'The colon tells you that the second half of the sentence explains the blank.',
        'The design avoids "ornate" features and uses "plain" walls and "simple" windows, so the blank must mean plain or unadorned.',
        '"Austere" means severely simple and without decoration. Choice D is correct.',
      ],
      hints: [
        '"Elaborate" means detailed and ornate, the opposite of the plain design described.',
        'Nothing in the text suggests the building is meant to be short-lived.',
        '"Chaotic" means disordered, but the text describes a simple, orderly design.',
        '',
      ],
    },
    {
      n: 3,
      difficulty: 'easy',
      passage:
        'Before publishing her findings, chemist Priya Natarajan repeated the experiment several times to ______ that the results were not due to chance or contamination.',
      prompt: WIC_PROMPT,
      choices: ['confirm', 'imagine', 'dispute', 'conceal'],
      answer: 'A',
      explanation: [
        'Scientists repeat experiments to check that a result is reliable.',
        'The blank must describe making sure the results were "not due to chance or contamination."',
        '"Confirm" means to establish the truth of something. Choice A is correct.',
      ],
      hints: [
        '',
        'Repeating an experiment produces evidence; it does not involve merely imagining an outcome.',
        'Natarajan wants to support her results before publishing, not argue against them.',
        'Repeating an experiment would reveal information, not hide it.',
      ],
    },
    {
      n: 4,
      difficulty: 'medium',
      passage:
        "Some critics have described the novelist's prose as ______, but her admirers argue that its brevity is precisely what gives each sentence its force: she rarely uses ten words where three will do.",
      prompt: WIC_PROMPT,
      choices: ['ornate', 'melodramatic', 'terse', 'archaic'],
      answer: 'C',
      explanation: [
        'The admirers praise the same quality the critics notice: "brevity." So the critics must be describing the prose as very short or clipped.',
        'The final clause confirms this: she "rarely uses ten words where three will do."',
        '"Terse" means brief to the point of seeming abrupt, which a critic might use negatively. Choice C is correct.',
      ],
      hints: [
        '"Ornate" means heavily decorated, which contradicts the emphasis on brevity.',
        '"Melodramatic" refers to exaggerated emotion, not to the length of sentences.',
        '',
        '"Archaic" means old-fashioned; the text is about word economy, not age.',
      ],
    },
    {
      n: 5,
      difficulty: 'medium',
      passage:
        'In the 1930s, many economists regarded the idea that government spending could shorten a recession as ______; only after the policy was tested in several countries did the theory gain widespread acceptance.',
      prompt: WIC_PROMPT,
      choices: ['self-evident', 'dubious', 'obsolete', 'unanimous'],
      answer: 'B',
      explanation: [
        'The second clause says the theory gained acceptance "only after" it was tested, implying it was not accepted at first.',
        'So the blank must describe a skeptical attitude toward the idea.',
        '"Dubious" means doubtful or questionable. Choice B is correct.',
      ],
      hints: [
        'If the idea were "self-evident," it would not have needed testing before gaining acceptance.',
        '',
        '"Obsolete" means outdated and replaced, but the idea was new and later accepted.',
        '"Unanimous" describes agreement among people, not an idea, and the text indicates disagreement.',
      ],
    },
    {
      n: 6,
      difficulty: 'medium',
      passage:
        "Historian Kenji Mori's account of the Meiji era does not simply ______ earlier scholarship; instead, it builds on previous studies while challenging several of their central assumptions.",
      prompt: WIC_PROMPT,
      choices: ['reiterate', 'obscure', 'fabricate', 'predict'],
      answer: 'A',
      explanation: [
        'The phrase "does not simply ______; instead" sets up a contrast with what the account actually does.',
        'The account "builds on" and "challenges" earlier work, so the blank must describe merely repeating that work.',
        '"Reiterate" means to say again. Choice A is correct.',
      ],
      hints: [
        '',
        'Nothing suggests the account hides earlier scholarship; it engages with it directly.',
        '"Fabricate" means to invent falsely, which is unrelated to the contrast the text sets up.',
        'Earlier scholarship already exists, so an account cannot "predict" it.',
      ],
    },
    {
      n: 7,
      difficulty: 'medium',
      passage:
        'The following text is from a short story. Mireille has just received a letter from her brother.\n\nMireille read the letter twice, then folded it with ______ care, creasing each edge as though the paper itself might break if handled carelessly.',
      prompt: WIC_PROMPT,
      choices: ['reckless', 'indifferent', 'hasty', 'meticulous'],
      answer: 'D',
      explanation: [
        'Mireille creases "each edge" as though the paper "might break if handled carelessly."',
        'The blank must describe extremely precise, careful handling.',
        '"Meticulous" means showing great attention to detail. Choice D is correct.',
      ],
      hints: [
        '"Reckless" means careless, the opposite of how Mireille treats the letter.',
        '"Indifferent" suggests she does not care, but her actions show deep concern.',
        '"Hasty" means rushed, but she creases every edge deliberately.',
        '',
      ],
    },
    {
      n: 8,
      difficulty: 'hard',
      passage:
        'Linguists once assumed that whistled languages, forms of speech in which words are conveyed through whistled tones, were ______ curiosities, used by only a handful of isolated communities. Recent surveys, however, have documented more than seventy such languages across five continents, suggesting that the practice is far more widespread than once believed.',
      prompt: WIC_PROMPT,
      choices: ['prevalent', 'sophisticated', 'marginal', 'incomprehensible'],
      answer: 'C',
      explanation: [
        'The earlier assumption was that whistled languages were "used by only a handful of isolated communities."',
        '"However" introduces the newer finding that the practice is "far more widespread than once believed," so the blank must convey rarity or minor importance.',
        '"Marginal" means of minor importance or on the edges. Choice C is correct.',
      ],
      hints: [
        '"Prevalent" means widespread, which is what the recent surveys show, not what linguists once assumed.',
        'The text discusses how common whistled languages are, not how complex they are.',
        '',
        'Nothing in the text suggests linguists thought whistled languages could not be understood.',
      ],
    },
    {
      n: 9,
      difficulty: 'hard',
      passage:
        'Because the fossil record for early flowering plants is so ______, paleobotanists must often reconstruct entire evolutionary lineages from a few scattered specimens, a task that requires them to make inferences that later discoveries may overturn.',
      prompt: WIC_PROMPT,
      choices: ['abundant', 'fragmentary', 'contentious', 'recent'],
      answer: 'B',
      explanation: [
        'The word "Because" signals that the blank explains why scientists work "from a few scattered specimens."',
        'So the blank must describe a record that is incomplete.',
        '"Fragmentary" means consisting of small, disconnected parts. Choice B is correct.',
      ],
      hints: [
        'An "abundant" record would not force scientists to rely on a few scattered specimens.',
        '',
        'The inferences may be debated, but the blank describes the fossil record itself, which is a cause of the uncertainty rather than the uncertainty.',
        'The age of the record does not explain why scientists have only a few specimens.',
      ],
    },
    {
      n: 10,
      difficulty: 'hard',
      passage:
        "Economist Elinor Ostrom's research challenged the view that shared resources such as fisheries and pastures are inevitably depleted. Studying communities around the world, she found that local users often devised rules that ______ their own consumption, preserving the resources for generations without the need for outside regulation.",
      prompt: WIC_PROMPT,
      choices: ['curtailed', 'exacerbated', 'documented', 'celebrated'],
      answer: 'A',
      explanation: [
        'Ostrom challenged the idea that shared resources are "inevitably depleted."',
        'The rules preserved resources "for generations," so they must have limited how much people used.',
        '"Curtailed" means reduced or restricted. Choice A is correct.',
      ],
      hints: [
        '',
        '"Exacerbated" means worsened; increased consumption would deplete, not preserve, resources.',
        'Merely recording consumption would not by itself explain how the resources were preserved.',
        'Praising consumption does not explain why the resources were preserved.',
      ],
    },
  ],
};

export const textStructureAndPurpose: RWTopicBank = {
  domainSlug: 'craft-and-structure',
  topicSlug: 'text-structure-and-purpose',
  codePrefix: 'RW-TSP',
  questions: [
    {
      n: 1,
      difficulty: 'easy',
      passage:
        'Honeybees communicate the location of food through a movement known as the waggle dance. A forager returning to the hive moves in a figure-eight pattern, and the angle of its straight "waggle" run relative to vertical indicates the direction of the food relative to the sun. The duration of the waggle run, meanwhile, signals how far away the food is.',
      prompt: 'Which choice best states the main purpose of the text?',
      choices: [
        'To argue that honeybees are the most intelligent insects',
        'To compare honeybee communication with that of other species',
        'To explain how honeybees use a dance to convey information about food',
        'To describe how scientists first discovered the waggle dance',
      ],
      answer: 'C',
      explanation: [
        'The first sentence introduces the waggle dance as a way bees communicate "the location of food."',
        'The next two sentences explain what the angle and the duration of the dance each communicate.',
        'The text as a whole explains how the dance conveys information about food. Choice C is correct.',
      ],
      hints: [
        'The text never compares honeybee intelligence with that of other insects.',
        'No other species is mentioned.',
        '',
        'The text describes how the dance works, not how or when it was discovered.',
      ],
    },
    {
      n: 2,
      difficulty: 'easy',
      passage:
        'Many people assume that the Sahara has always been a desert. However, evidence from ancient lake sediments and from rock art depicting giraffes and hippopotamuses indicates that between roughly 11,000 and 5,000 years ago, much of the region was a green landscape of grasslands and lakes. Researchers attribute this "Green Sahara" period to shifts in Earth\'s orbit that strengthened the African monsoon.',
      prompt: 'Which choice best describes the overall structure of the text?',
      choices: [
        'It presents a common assumption, then offers evidence that contradicts it and an explanation for that evidence.',
        'It describes a scientific debate and then declares one side correct.',
        'It outlines a historical event and then predicts when that event will recur.',
        'It lists several competing theories and explains why each one fails.',
      ],
      answer: 'A',
      explanation: [
        'Sentence 1 states an assumption: the Sahara "has always been a desert."',
        'Sentence 2 begins with "However" and gives evidence that the region was once green; sentence 3 explains why.',
        'This matches assumption, counterevidence, explanation. Choice A is correct.',
      ],
      hints: [
        '',
        'The text does not present two sides of a scientific debate.',
        'The text never predicts a future Green Sahara.',
        'Only one explanation (orbital shifts) is offered, and it is not rejected.',
      ],
    },
    {
      n: 3,
      difficulty: 'easy',
      passage:
        'The following text is from a short story. Theo is preparing for his first day at a new job.\n\nTheo laid out his clothes the night before: a pressed shirt, dark trousers, and the tie his grandfather had given him. He set two alarms, then a third. When he finally lay down, he stared at the ceiling, rehearsing the introduction he planned to give his new coworkers until the words lost their meaning.',
      prompt: 'Which choice best states the main purpose of the text?',
      choices: [
        'To describe the layout of the office where Theo will work',
        'To explain why Theo chose his particular career',
        "To contrast Theo's personality with his grandfather's",
        "To portray Theo's nervous anticipation before an important event",
      ],
      answer: 'D',
      explanation: [
        'Theo prepares his clothes early, sets three alarms, and cannot sleep while rehearsing an introduction.',
        'Each detail shows anxiety and anticipation about his first day.',
        'The text mainly portrays his nervousness. Choice D is correct.',
      ],
      hints: [
        'The office is never described.',
        'The text does not explain why Theo chose his job.',
        'The grandfather is mentioned only as the giver of a tie; his personality is not described.',
        '',
      ],
    },
    {
      n: 4,
      difficulty: 'medium',
      passage:
        'Urban planners have long assumed that adding lanes to a highway reduces traffic congestion. Yet studies of highway expansions in the United States have repeatedly found that congestion returns to its previous level within a few years. Economists call this phenomenon "induced demand": when driving becomes easier, people choose to drive more often and for longer distances, quickly filling the new capacity.',
      prompt: 'Which choice best describes the function of the third sentence in the overall structure of the text?',
      choices: [
        'It offers an alternative solution to the problem described in the first sentence.',
        'It provides an explanation for the finding presented in the second sentence.',
        'It questions the reliability of the studies mentioned in the second sentence.',
        'It restates the assumption described in the first sentence.',
      ],
      answer: 'B',
      explanation: [
        'Sentence 2 reports a finding: congestion returns after highways are widened.',
        'Sentence 3 names this phenomenon and explains why it happens: easier driving leads people to drive more.',
        'The third sentence explains the finding in the second sentence. Choice B is correct.',
      ],
      hints: [
        'The third sentence explains why widening fails; it does not propose a different solution.',
        '',
        'The third sentence accepts the studies\' findings rather than questioning them.',
        'The third sentence explains why the assumption is wrong rather than restating it.',
      ],
    },
    {
      n: 5,
      difficulty: 'medium',
      passage:
        'In 1960, primatologist Jane Goodall observed chimpanzees in Tanzania stripping leaves from twigs and inserting the twigs into termite mounds to extract insects. At the time, toolmaking was widely considered a defining trait of humans. Goodall\'s observation therefore prompted her mentor, Louis Leakey, to remark that scientists would now have to redefine "tool," redefine "man," or accept chimpanzees as humans.',
      prompt: 'Which choice best describes the function of the second sentence in the overall structure of the text?',
      choices: [
        'It describes the method Goodall used to collect her data.',
        'It introduces a claim that Goodall later rejected in her own writing.',
        "It provides context that explains why Goodall's observation was significant.",
        "It summarizes Leakey's response to Goodall's work.",
      ],
      answer: 'C',
      explanation: [
        'Sentence 1 describes what Goodall observed; sentence 3 describes the dramatic reaction to it.',
        'Sentence 2 states the prevailing belief that toolmaking was uniquely human, and sentence 3 begins with "therefore," linking that belief to the reaction.',
        'The second sentence supplies the background that makes the observation important. Choice C is correct.',
      ],
      hints: [
        'The second sentence describes a belief held at the time, not Goodall\'s research method.',
        'The text does not mention Goodall\'s own writing or anything she later rejected.',
        '',
        "Leakey's response appears in the third sentence, not the second.",
      ],
    },
    {
      n: 6,
      difficulty: 'medium',
      passage:
        "Some literary scholars argue that a novel's meaning is fixed by its author's intentions. Others contend that meaning emerges only through the act of reading, so that each reader effectively completes the text. Critic Lena Okafor proposes a middle course: she suggests that texts and readers act together, with neither fully determining the outcome, much as two musicians shape a performance through their interaction.",
      prompt: 'Which choice best describes the overall structure of the text?',
      choices: [
        'It describes a single theory and then lists its applications.',
        'It presents a scholarly consensus and then explains why it emerged.',
        'It traces the historical development of a literary movement.',
        'It summarizes two opposing views and then presents a perspective that combines elements of both.',
      ],
      answer: 'D',
      explanation: [
        'Sentences 1 and 2 present two contrasting views: meaning comes from the author vs. meaning comes from the reader.',
        'Sentence 3 introduces Okafor\'s "middle course," in which texts and readers act together.',
        'The text moves from two opposing views to a combined view. Choice D is correct.',
      ],
      hints: [
        'The text presents three views, not one theory with applications.',
        'The first two sentences show disagreement, not consensus.',
        'The text does not describe change over time or a movement.',
        '',
      ],
    },
    {
      n: 7,
      difficulty: 'medium',
      passage:
        'The following text is from a novel. Ines, a botanist, has returned to the greenhouse where she worked as a young woman.\n\nThe glass panels were cloudier than she remembered, and someone had replaced the old iron benches with plastic ones. Still, when she breathed in, the air carried the same damp sweetness of soil and orchid bloom. For a moment she was twenty-two again, a notebook in her hand and no idea yet of all the places she would go.',
      prompt:
        'Which choice best describes the function of the second sentence ("Still, when she breathed in . . . orchid bloom") in the text as a whole?',
      choices: [
        'It marks a shift from details that have changed to a detail that has remained the same.',
        'It explains why Ines decided to return to the greenhouse.',
        'It suggests that Ines regrets her decision to become a botanist.',
        'It identifies the specific orchids Ines studied as a young woman.',
      ],
      answer: 'A',
      explanation: [
        'The first sentence lists changes: cloudier glass and new benches.',
        'The second sentence begins with "Still" and notes that the smell is "the same," which then triggers the memory in the third sentence.',
        'The sentence pivots from what has changed to what has not. Choice A is correct.',
      ],
      hints: [
        '',
        'The text never states why Ines returned.',
        'The memory is wistful, but nothing suggests she regrets her career.',
        'No specific orchid species is identified.',
      ],
    },
    {
      n: 8,
      difficulty: 'hard',
      passage:
        'Many astronomers once believed that planetary systems resembling our own, with small rocky planets close to the star and gas giants farther out, were typical. The discovery of "hot Jupiters," gas giants orbiting extremely close to their stars, complicated this view. Yet some researchers caution against concluding that our solar system is unusual: hot Jupiters are among the easiest planets to detect, so their prevalence in early surveys may reflect the limits of detection methods rather than the true distribution of planetary systems.',
      prompt: 'Which choice best describes the function of the last sentence in the overall structure of the text?',
      choices: [
        'It provides additional evidence that the solar system is atypical.',
        'It raises the possibility that a conclusion suggested by recent discoveries may be premature.',
        'It explains why astronomers first proposed that most planetary systems resemble the solar system.',
        'It argues that hot Jupiters are more common than any other type of planet.',
      ],
      answer: 'B',
      explanation: [
        'Sentence 2 implies that hot Jupiters make our solar system look unusual.',
        'Sentence 3 begins with "Yet" and warns against that conclusion, because hot Jupiters are easy to detect and may be overrepresented.',
        'The last sentence suggests the conclusion may be premature. Choice B is correct.',
      ],
      hints: [
        'The last sentence cautions against concluding the solar system is unusual; it does not support that conclusion.',
        '',
        'The origin of the earlier belief is not explained in the last sentence.',
        'The last sentence suggests hot Jupiters may seem more common than they are, not that they are the most common planets.',
      ],
    },
    {
      n: 9,
      difficulty: 'hard',
      passage:
        'Traditional accounts of the Industrial Revolution emphasize inventions such as the steam engine and the mechanized loom. Historian Jan de Vries, however, has argued that changes in household behavior preceded and helped enable these technological shifts. Beginning in the late 1600s, he contends, families in northwestern Europe began working longer hours and selling more of their labor on the market so that they could purchase newly available consumer goods, a development de Vries calls an "industrious revolution."',
      prompt: 'Which choice best states the main purpose of the text?',
      choices: [
        'To describe how the steam engine transformed household labor in Europe',
        'To argue that consumer goods were unavailable before the Industrial Revolution',
        'To present a historian\'s view that a change in household behavior helped set the stage for industrialization',
        'To compare the work habits of European families with those of families in other regions',
      ],
      answer: 'C',
      explanation: [
        'The text opens with the traditional, invention-focused account and then pivots with "however" to de Vries\'s argument.',
        'The remainder explains his claim that households began working more to buy goods, which preceded and enabled industrial change.',
        'The main purpose is to present de Vries\'s view. Choice C is correct.',
      ],
      hints: [
        'De Vries argues that household changes came before the steam engine, not that the engine caused them.',
        'The text says families sought "newly available" goods, not that goods were unavailable before industrialization.',
        '',
        'No families outside northwestern Europe are discussed.',
      ],
    },
    {
      n: 10,
      difficulty: 'hard',
      passage:
        'The following text is from a short story. The narrator describes a dinner party hosted by Mrs. Pell.\n\nMrs. Pell believed that conversation, like furniture, should be arranged in advance. She seated each guest beside the person she had determined would find him most agreeable, supplied each pair with a topic, and then watched from the head of the table with the satisfied air of a gardener surveying a well-pruned hedge. That the guests occasionally wished to speak of something else did not, it seemed, occur to her.',
      prompt: 'Which choice best describes the function of the final sentence in the text as a whole?',
      choices: [
        "It offers a gently ironic observation that undercuts Mrs. Pell's confidence in her arrangements.",
        "It reveals that the guests openly rebelled against Mrs. Pell's plans.",
        "It explains the reasoning behind Mrs. Pell's seating choices.",
        "It shifts the focus from Mrs. Pell to the narrator's own interest in gardening.",
      ],
      answer: 'A',
      explanation: [
        'The first sentences show Mrs. Pell carefully controlling conversation and feeling "satisfied."',
        'The final sentence notes, with understatement ("it seemed"), that she never considered what the guests themselves wanted.',
        'This wry observation exposes a blind spot in her confident planning. Choice A is correct.',
      ],
      hints: [
        '',
        'The guests only "occasionally wished" to change topics; there is no open rebellion.',
        'Her reasoning is given in the second sentence; the final sentence points out what she failed to consider.',
        'The gardening comparison describes Mrs. Pell, and the final sentence stays focused on her.',
      ],
    },
  ],
};

const CTC_PASSAGE = (t1: string, t2: string) => `Text 1\n${t1}\n\nText 2\n${t2}`;

export const crossTextConnections: RWTopicBank = {
  domainSlug: 'craft-and-structure',
  topicSlug: 'cross-text-connections',
  codePrefix: 'RW-CTC',
  questions: [
    {
      n: 1,
      difficulty: 'easy',
      passage: CTC_PASSAGE(
        'Some nutrition researchers argue that breakfast is the most important meal of the day, citing studies in which people who regularly eat breakfast tend to have healthier body weights than people who skip it.',
        'Randomized controlled trials, in which participants are assigned either to eat or to skip breakfast, have generally found little difference in weight between the two groups. Researchers note that the earlier studies were observational: people who eat breakfast may differ in other ways, such as exercising more, that account for their healthier weights.'
      ),
      prompt: 'Based on the texts, how would the author of Text 2 most likely respond to the studies cited in Text 1?',
      choices: [
        'By agreeing that the studies prove that eating breakfast causes weight loss',
        'By arguing that the studies do not establish that eating breakfast itself causes healthier body weights',
        'By claiming that the studies exaggerated the number of people who skip breakfast',
        'By suggesting that the studies should have focused only on exercise rather than on diet',
      ],
      answer: 'B',
      explanation: [
        'Text 1 relies on studies showing that breakfast eaters tend to have healthier weights.',
        'Text 2 points out that those studies were observational, so other factors (like exercise) might explain the link, and controlled trials found little effect.',
        'The author of Text 2 would say the studies show correlation, not causation. Choice B is correct.',
      ],
      hints: [
        'Text 2 challenges, rather than accepts, a causal link between breakfast and weight.',
        '',
        'Text 2 does not discuss how many people skip breakfast.',
        'Text 2 mentions exercise only as a possible confounding factor, not as the proper sole focus of research.',
      ],
    },
    {
      n: 2,
      difficulty: 'easy',
      passage: CTC_PASSAGE(
        'Many musicians believe that the violins built by Antonio Stradivari in the early 1700s produce a tone that no modern instrument can match.',
        "In a 2012 study led by acoustician Claudia Fritz, experienced violinists played both old Italian violins, including instruments by Stradivari, and high-quality new violins while wearing goggles that prevented them from seeing which instrument they were playing. Most players preferred a new violin, and they could not reliably identify which instruments were old."
      ),
      prompt: "Based on the texts, how would Fritz's team (Text 2) most likely respond to the belief described in Text 1?",
      choices: [
        'By agreeing that new violins cannot match the tone of Stradivari instruments',
        "By arguing that modern violin makers should copy Stradivari's construction techniques",
        'By claiming that Stradivari violins are louder but less pleasant than new violins',
        'By asserting that the belief is not supported when players cannot see which instruments they are playing',
      ],
      answer: 'D',
      explanation: [
        'Text 1 describes a belief that Stradivari violins are unmatched.',
        'In Text 2, players who could not see the instruments mostly preferred new violins and could not tell old from new.',
        'The study suggests the belief does not hold up in blind testing. Choice D is correct.',
      ],
      hints: [
        'The study found most players preferred a new violin, which contradicts this belief.',
        'Text 2 says nothing about construction techniques.',
        'Text 2 does not compare the volume of the instruments.',
        '',
      ],
    },
    {
      n: 3,
      difficulty: 'easy',
      passage: CTC_PASSAGE(
        'Some city officials argue that converting downtown streets into pedestrian-only zones hurts local businesses, because customers who drive can no longer park near the shops they want to visit.',
        'A study of twelve European cities that created pedestrian-only zones found that retail sales in those zones rose by an average of 15 percent over five years, as foot traffic increased and shoppers lingered longer.'
      ),
      prompt: 'Based on the texts, how would the author of Text 2 most likely respond to the argument in Text 1?',
      choices: [
        'By pointing out that evidence suggests pedestrian-only zones can increase business activity',
        'By agreeing that a lack of nearby parking is the main factor in retail sales',
        'By noting that cities outside Europe have not tried pedestrian-only zones',
        'By arguing that city officials should consult business owners before making changes',
      ],
      answer: 'A',
      explanation: [
        'Text 1 claims pedestrian-only zones hurt businesses.',
        'Text 2 reports that retail sales rose an average of 15 percent in such zones.',
        "Text 2's author would cite this evidence to counter Text 1's argument. Choice A is correct.",
      ],
      hints: [
        '',
        'Text 2 shows sales rising without nearby parking, which undermines this idea.',
        'Text 2 says nothing about cities outside Europe.',
        'Text 2 presents data, not a recommendation about consulting business owners.',
      ],
    },
    {
      n: 4,
      difficulty: 'medium',
      passage: CTC_PASSAGE(
        'For decades, many archaeologists held that symbolic behavior, such as painting and personal ornamentation, was unique to Homo sapiens. Neanderthals, in this view, were capable toolmakers but lacked the cognitive capacity for abstract representation.',
        'In 2018, researchers using uranium-thorium dating reported that red markings in three Spanish caves were at least 64,000 years old, roughly 20,000 years before modern humans are thought to have arrived in Europe. If the dates are accurate, the markings must have been made by Neanderthals.'
      ),
      prompt: 'Based on the texts, how would the researchers in Text 2 most likely respond to the view described in Text 1?',
      choices: [
        'By agreeing that Neanderthals lacked the capacity for abstract representation',
        'By arguing that the cave markings in Spain were made by modern humans',
        'By suggesting that their findings, if accurate, challenge the view that symbolic behavior is unique to Homo sapiens',
        'By claiming that uranium-thorium dating cannot be used to date cave art',
      ],
      answer: 'C',
      explanation: [
        'Text 1 describes the view that only Homo sapiens engaged in symbolic behavior.',
        'Text 2 reports cave markings that predate modern humans in Europe and so must have been made by Neanderthals.',
        'Those findings, if the dates hold, contradict the view in Text 1. Choice C is correct.',
      ],
      hints: [
        'The findings suggest Neanderthals did produce symbolic markings.',
        'Text 2 states the markings predate the arrival of modern humans in Europe.',
        '',
        'The researchers in Text 2 used uranium-thorium dating to reach their conclusion, so they would not reject it.',
      ],
    },
    {
      n: 5,
      difficulty: 'medium',
      passage: CTC_PASSAGE(
        'Some ecologists advocate "rewilding," the reintroduction of large predators such as wolves to ecosystems from which they have disappeared. Advocates often point to Yellowstone National Park, where the return of wolves in 1995 is said to have reduced elk browsing, allowing willow and aspen trees to recover along streams.',
        "Ecologist Dana Whitfield argues that the Yellowstone story may be oversimplified. Elk numbers also fell because of drought, hunting outside the park, and growing bear populations, and in many areas willows have not recovered even where wolves are present. Untangling the wolves' specific contribution, she argues, requires more careful study."
      ),
      prompt: 'Based on the texts, how would Whitfield (Text 2) most likely characterize the claim about Yellowstone in Text 1?',
      choices: [
        'As entirely disproven by recent evidence',
        'As attributing to wolves an effect that may have several causes',
        'As accurate but irrelevant to rewilding efforts elsewhere',
        'As underestimating the number of wolves that were reintroduced',
      ],
      answer: 'B',
      explanation: [
        'Text 1 credits wolves with reducing elk browsing and allowing trees to recover.',
        'Whitfield lists other factors (drought, hunting, bears) that reduced elk and says the wolves\' "specific contribution" is unclear.',
        'She sees the claim as giving wolves sole credit for an effect with multiple causes. Choice B is correct.',
      ],
      hints: [
        'Whitfield calls the story "oversimplified" and asks for more study; she does not say it is entirely false.',
        '',
        'Whitfield questions the accuracy of the claim and does not discuss other rewilding efforts.',
        'Text 2 does not discuss how many wolves were reintroduced.',
      ],
    },
    {
      n: 6,
      difficulty: 'medium',
      passage: CTC_PASSAGE(
        'A study of a large travel agency found that call-center employees who worked from home completed 13 percent more calls than colleagues in the office, largely because they took fewer breaks and sick days. Such findings suggest that remote work generally boosts productivity.',
        'Results from call centers may not apply to jobs that depend on collaboration. Research on software engineers, for example, has found that remote teams communicate less often across groups, which can slow the exchange of new ideas. The effect of remote work on productivity, therefore, likely depends on the nature of the work.'
      ),
      prompt: 'Based on the texts, how would the author of Text 2 most likely respond to the conclusion in Text 1?',
      choices: [
        'By cautioning that the conclusion may generalize too broadly from one kind of job',
        'By agreeing that remote work increases productivity in all industries',
        'By arguing that call-center employees are less productive at home than in the office',
        'By suggesting that the travel agency study miscounted the number of calls completed',
      ],
      answer: 'A',
      explanation: [
        'Text 1 draws a broad conclusion ("remote work generally boosts productivity") from call-center data.',
        'Text 2 says call-center results "may not apply" to collaborative jobs and that the effect "depends on the nature of the work."',
        'Text 2 would warn that Text 1 overgeneralizes. Choice A is correct.',
      ],
      hints: [
        '',
        'Text 2 explicitly argues that the effect depends on the type of work.',
        'Text 2 does not dispute the call-center findings themselves.',
        'Text 2 does not question how the calls were counted.',
      ],
    },
    {
      n: 7,
      difficulty: 'medium',
      passage: CTC_PASSAGE(
        "Literary critics have often read Mary Shelley's novel Frankenstein (1818) primarily as a warning about the dangers of scientific ambition: Victor Frankenstein oversteps natural limits and is punished for his pride.",
        "Scholar Imani Brooks contends that the novel is at least equally concerned with failures of care. Victor's real transgression, she argues, is not creating life but abandoning the being he created, who becomes violent only after being repeatedly rejected by the humans he encounters."
      ),
      prompt: 'Based on the texts, how would Brooks (Text 2) most likely respond to the reading described in Text 1?',
      choices: [
        'By rejecting the idea that Frankenstein addresses science at all',
        'By arguing that Shelley intended the novel mainly for young readers',
        "By agreeing that Victor's ambition is his only significant error",
        'By suggesting that the reading overlooks another important concern of the novel',
      ],
      answer: 'D',
      explanation: [
        'Text 1 presents a reading focused on scientific ambition.',
        'Brooks says the novel is "at least equally" about failures of care, especially Victor\'s abandonment of his creation.',
        'She would say the traditional reading misses an equally important theme. Choice D is correct.',
      ],
      hints: [
        '"At least equally concerned" implies Brooks accepts that the novel addresses ambition; she adds another concern rather than rejecting the first.',
        'Neither text discusses the intended audience.',
        "Brooks argues Victor's main transgression is abandonment, not ambition.",
        '',
      ],
    },
    {
      n: 8,
      difficulty: 'hard',
      passage: CTC_PASSAGE(
        'Many linguists have held that languages with complex grammatical systems tend to simplify over time when they are learned by large numbers of adult second-language speakers, since adults struggle to master irregular forms. English, which lost most of its noun case endings after extensive contact with speakers of Old Norse, is often cited as an example.',
        "Linguist Tomás Reyes acknowledges that contact can simplify grammar but notes that the outcome depends on the type of contact. Where children grow up bilingual in two languages over many generations, he observes, complexity can actually increase, as features from one language are borrowed into the other while the language's existing features are retained."
      ),
      prompt: 'Based on the texts, how would Reyes (Text 2) most likely respond to the view presented in Text 1?',
      choices: [
        'By rejecting the idea that language contact affects grammar',
        'By arguing that English did not in fact lose its noun case endings',
        'By accepting that the view may hold in some situations while maintaining that it does not describe the effects of all language contact',
        'By claiming that adult learners master irregular forms more easily than children do',
      ],
      answer: 'C',
      explanation: [
        'Text 1 claims that contact with adult learners simplifies grammar.',
        'Reyes "acknowledges that contact can simplify grammar" but argues that long-term childhood bilingualism can increase complexity.',
        'He partially accepts the view while limiting its scope. Choice C is correct.',
      ],
      hints: [
        'Reyes says contact affects grammar in different ways; he does not deny its effect.',
        "Reyes does not dispute the example of English.",
        '',
        'Reyes contrasts adult contact with childhood bilingualism; he makes no claim that adults learn irregular forms more easily.',
      ],
    },
    {
      n: 9,
      difficulty: 'hard',
      passage: CTC_PASSAGE(
        'Standard economic models assume that people make choices that maximize their own material benefit. In the "ultimatum game," one player proposes how to split a sum of money with a second player, who can accept or reject the offer; if the offer is rejected, neither player receives anything. The models predict that the responder should accept any offer greater than zero, since something is better than nothing.',
        'In experiments across many countries, responders routinely reject offers below about 20 to 30 percent of the total, sacrificing money to punish what they perceive as unfair splits. Anthropologists who ran the game in fifteen small-scale societies further found that typical offers varied widely from one society to another, tracking local norms about cooperation and sharing.'
      ),
      prompt: 'Based on the texts, how would the researchers in Text 2 most likely respond to the prediction described in Text 1?',
      choices: [
        'By agreeing with it, since responders in most societies accept any offer greater than zero',
        "By arguing that it fails to account for people's concern with fairness and the influence of social norms",
        'By proposing that proposers, unlike responders, behave exactly as the models predict',
        'By suggesting that the game should be played only with very large sums of money',
      ],
      answer: 'B',
      explanation: [
        'Text 1 predicts responders will accept any positive offer.',
        'Text 2 shows responders reject low offers to punish unfairness, and offers vary with local norms of sharing.',
        'Both findings show the prediction ignores fairness and social norms. Choice B is correct.',
      ],
      hints: [
        'Text 2 reports that responders routinely reject low offers.',
        '',
        'Text 2 says offers vary with local norms, which does not show proposers behaving exactly as predicted.',
        'Text 2 does not discuss the size of the sums involved.',
      ],
    },
    {
      n: 10,
      difficulty: 'hard',
      passage: CTC_PASSAGE(
        'Popular histories often portray the 1953 discovery of the structure of DNA as the achievement of James Watson and Francis Crick, who built the double-helix model at the University of Cambridge.',
        'Other historians emphasize that the model depended on X-ray diffraction images produced by Rosalind Franklin and her student Raymond Gosling, most famously "Photo 51," which Watson viewed without Franklin\'s knowledge. On this view, the discovery was a collective enterprise, and accounts that center on two individuals distort how science actually works.'
      ),
      prompt: 'Based on the texts, the historians in Text 2 would most likely consider the portrayal in Text 1 to be',
      choices: [
        'accurate, because Watson and Crick were the ones who built the double-helix model.',
        'irrelevant, because the structure of DNA had been fully described by other scientists years earlier.',
        'exaggerated, because the double-helix model was later shown to be incorrect.',
        'incomplete, because it neglects the contributions of researchers whose work made the model possible.',
      ],
      answer: 'D',
      explanation: [
        'Text 1 credits Watson and Crick alone.',
        'Text 2 stresses that the model depended on Franklin and Gosling\'s images and calls the discovery "a collective enterprise."',
        'Those historians would see Text 1\'s portrayal as leaving out key contributors. Choice D is correct.',
      ],
      hints: [
        'Text 2 argues that focusing on Watson and Crick alone distorts the story.',
        'Text 2 does not claim the structure was described earlier by others.',
        'Text 2 does not say the double-helix model was wrong.',
        '',
      ],
    },
  ],
};
