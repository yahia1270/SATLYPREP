# Batch 12-08: Form/Structure/Sense items with short passages and/or thin explanations.
P = {}
def X(code, pre, post, body, hints, **kw): rwext(CUR, P, code, pre, post, body, hints, **kw)
def KC(c): return CUR[c]['choice' + CUR[c]['correctChoice']]
def others(c): return [L for L in 'ABCD' if L != CUR[c]['correctChoice']]
def keep(c, extra=None):
    """Keep existing hints that are already full sentences; replace short ones from `extra`."""
    out = {}
    for L in others(c):
        h = CUR[c]['hint' + L]
        out[L] = h if len(h) >= 40 else (extra or {}).get(L, h)
    return out
def finite(c, subj):
    k = CUR[c]['correctChoice']
    return (f'The subject, {subj}, needs a main verb; the words set off by commas only describe it. "{KC(c)}" (choice {k}) is the only finite verb among the choices. '
            'The other choices are nonfinite forms (an infinitive or a participle), which cannot serve as a main verb, so they would leave the sentence incomplete.')
def modifier(c, phrase, doer):
    return (f'The opening phrase, "{phrase}," describes {doer}, so {doer} must come immediately after the comma. Only choice {CUR[c]["correctChoice"]} places {doer} there. '
            'Each other choice puts something else right after the phrase, so the sentence illogically says that thing did the action.')
def agree(c, subj, num, between):
    k = CUR[c]['correctChoice']; o = 'plural' if num == 'singular' else 'singular'
    return (f'The subject is {subj}, which is {num}; {between} describes it but does not change its number. A {num} subject needs a {num} verb, so "{KC(c)}" (choice {k}) is correct. '
            f'The other choices are {o} forms that do not agree with the subject.')

X('RW-FSS-112', '', '',
  'The Sun began existing in the past and still exists, and the sentence goes on to say it "will continue to shine." An action that started in the past and continues to the present calls for the present perfect, "has existed" (choice C). "Existed" suggests the Sun no longer exists, "had existed" needs a past reference point, and "will exist" is future.', keep('RW-FSS-112'))
X('RW-FSS-113', 'Coastal engineers had warned for years that the harbor district was vulnerable to storm surges.', '',
  'The sentence describes a situation contrary to past fact: the city did not invest in barriers. With "If … had invested" in the condition, the result clause uses "would have" plus a past participle, so "would have caused" (choice A) is correct. "Caused" is a simple past statement of fact, "would cause" refers to a present or future hypothetical, and "will cause" is future.',
  {'B': '"Caused" states a fact, but the sentence describes what would have happened under different conditions.', 'C': '"Would cause" refers to a present or future hypothetical, but the condition is in the past ("had invested").', 'D': '"Will cause" is future tense and does not fit a hypothetical past situation.'})
X('RW-FSS-114', '', 'The fern’s ability has made it a model for researchers studying how plants might be engineered to survive droughts.',
  modifier('RW-FSS-114', 'Admired for its ability to survive extreme dehydration', '"the resurrection fern"'),
  {'A': 'This places "scientists" after the phrase, so it says the scientists are admired for surviving dehydration.', 'B': 'This places "most of the resurrection fern’s water" after the phrase, so it says the water is admired.', 'C': 'This places "a single rain" after the phrase, so it says the rain is admired for surviving dehydration.'})
X('RW-FSS-115', '', 'The painting is now one of the most recognized works of art in the world.',
  modifier('RW-FSS-115', 'Painted in 1889 while the artist was staying at an asylum in Saint-Rémy', '"The Starry Night"'),
  {'A': 'This places "Van Gogh’s room" after the phrase, so it says the room was painted in 1889.', 'C': 'This places "Vincent van Gogh" after the phrase, so it says the artist himself was painted in 1889.', 'D': 'This places "viewers" after the phrase, so it says the viewers were painted in 1889.'})
X('RW-FSS-116', '', '', finite('RW-FSS-116', '"The Erie Canal"'), keep('RW-FSS-116'))
X('RW-FSS-117', '', '',
  'The verb "hoping" is followed by an infinitive ("hoping to do something"), so "to slow" (choice D) is correct. "Hoping slowed," "hoping slowing," and "hoping slow" are not standard English constructions.',
  {'A': '"Hope" is followed by an infinitive ("to slow"), not by a past-tense verb.', 'B': '"Hope" is followed by an infinitive, not by an -ing form.', 'C': '"Hope" is followed by "to" plus a verb; "hoping slow" is ungrammatical.'})
X('RW-FSS-118', '', '', finite('RW-FSS-118', '"Grace Hopper"'), keep('RW-FSS-118'))
X('RW-FSS-119', '', '', agree('RW-FSS-119', '"The intricate carvings"', 'plural', 'the material from "on the walls of the Angkor Wat temple complex" through "which depict scenes from Hindu epics"'), keep('RW-FSS-119'))
X('RW-FSS-120', '', 'The study compared median home prices with the share of land in each city zoned only for single-family houses.',
  agree('RW-FSS-120', '"The economist’s analysis"', 'singular', '"of housing prices across forty cities"'), keep('RW-FSS-120'))
X('RW-FSS-121', 'The chemistry class was testing how different metal salts change the color of a flame.', '',
  'With "not only … but also," the verb agrees with the nearer subject. Here that is "their teacher," which is singular, so "was" (choice A) is correct. "Were," "have been," and "are" are plural forms that agree with "students," the farther subject.',
  {'B': '"Were" agrees with "students," but the verb must agree with the nearer subject, "their teacher."', 'C': '"Have been" is plural, but the nearer subject, "their teacher," is singular.', 'D': '"Are" is plural and present tense, but the nearer subject is singular and the event is in the past.'})
X('RW-FSS-122', '', '',
  'This sentence is inverted: the subject, "a small helicopter named Ingenuity," comes after the verb. "Helicopter" is singular, so the singular verb "was" (choice C) is correct. "Were," "are," and "have been" are plural forms that agree with "instruments," which belongs to the introductory phrase rather than the subject.', keep('RW-FSS-122'))
X('RW-FSS-123', '', 'The program ended with a symphony that the orchestra had commissioned from a local composer.',
  'The concert belongs to "The orchestra," a singular collective noun acting as a unit, so the blank needs the singular possessive pronoun "its" (choice A). "They’re" means "they are," "it’s" means "it is," and "their" is plural.',
  {'B': '"They’re" means "they are," which does not fit before "final concert."', 'C': '"It’s" means "it is," which does not fit before "final concert."', 'D': '"Their" is plural, but "The orchestra" acts as a single unit here.'})
X('RW-FSS-124', '', '',
  'The blank begins a relative clause that refers to "rumbles," things rather than people, and the clause is joined to the main clause by a comma. "Many of which" (choice A) correctly introduces such a clause. "Them" and "these" would create a second independent clause joined only by a comma (a comma splice), and "whom" refers to people.', keep('RW-FSS-124', {'D': '"Whom" refers to people, but the clause describes rumbles.'}))
X('RW-FSS-126', 'Two radio telescopes on different continents observed the same region of the sky on the same night.', '',
  'The results belong to "the two telescopes," so the blank needs a plural possessive: "telescopes’" (choice B). "Telescope’s" is singular possessive, which conflicts with "two." "Telescopes" shows no possession, and "telescopes’s" is not standard.',
  {'A': '"Telescopes’s" is not standard; a plural ending in -s takes only an apostrophe.', 'C': '"Telescope’s" is singular possessive, but the results belong to two telescopes.', 'D': '"Telescopes" has no apostrophe, so it cannot show possession.'})
X('RW-FSS-128', '', 'The shards had been buried beneath a layer of ash from a nearby volcanic eruption.',
  'The finding of the shards happened "the previous summer," before the archaeologist’s explanation, which is itself in the past ("explained"). An action completed before another past action calls for the past perfect, "had found" (choice C). "Finds" is present, "will find" is future, and "has found" connects the action to the present.',
  {'A': '"Finds" is present tense, but the finding happened the previous summer.', 'B': '"Will find" is future tense, but the finding already happened.', 'D': '"Has found" connects the action to the present, but it happened before another past event.'})
X('RW-FSS-129', '', '',
  'The phrase "in 2017" places the action at a specific time in the past, so the simple past "deliberately steered" (choice D) is correct. "Will deliberately steer" is future, "deliberately steers" is present, and "has deliberately steered" (present perfect) is not used with a specific past time.', keep('RW-FSS-129'))
X('RW-FSS-130', '', 'The species combined a small brain with hands and feet surprisingly similar to those of modern humans.',
  modifier('RW-FSS-130', 'Discovered in a cave in South Africa in 2013', '"the fossils of Homo naledi"'),
  {'A': 'This places "ideas" after the phrase, so it says ideas were discovered in a cave.', 'B': 'This places "early human evolution" after the phrase, so it says evolution was discovered in a cave.', 'D': 'This places "scientists" after the phrase, so it says scientists were discovered in a cave.'})
X('RW-FSS-131', '', 'Some individuals have been tracked flying around the entire Southern Ocean in less than two months.',
  modifier('RW-FSS-131', 'With a wingspan of up to 3.5 meters', '"the wandering albatross"'),
  {'A': 'This places "gliding" after the phrase, so it says gliding has a wingspan.', 'C': 'This places "the ocean" after the phrase, so it says the ocean has a wingspan.', 'D': 'This places "hours of gliding" after the phrase, so it says hours have a wingspan.'})
X('RW-FSS-132', '', '', finite('RW-FSS-132', '"The Lascaux cave paintings in southern France"'), keep('RW-FSS-132'))
X('RW-FSS-133', '', 'The blood banks he helped establish saved thousands of wounded soldiers.',
  'The blank begins a phrase that describes a result of Drew’s work. A participial phrase attached after the comma ("making large-scale blood banks possible") does this correctly, as in choice D. "And he making" (choice A) is ungrammatical, "made" (choice B) without a subject or conjunction cannot follow the comma, and "he made" (choice C) creates a comma splice.',
  {'A': '"And he making" is ungrammatical; "making" cannot be the verb for "he."', 'B': '"Made" without a subject or conjunction cannot join the sentence after a comma.', 'C': '"He made" is a second independent clause joined by only a comma, which is a comma splice.'})
X('RW-FSS-134', '', '', finite('RW-FSS-134', '"officials"').replace('the words set off by commas only describe it', 'the opening phrase explains the purpose'), keep('RW-FSS-134'))
X('RW-FSS-138', '', 'Her maps show that the butterflies rely on a narrow corridor of milkweed-rich land across Texas.',
  modifier('RW-FSS-138', 'Having studied the migration of monarch butterflies for over two decades', '"entomologist Ruth Okafor"'), keep('RW-FSS-138'))
X('RW-FSS-139', '', 'The crossing took nearly an hour in good weather and was often canceled in storms.',
  '"Before the bridge opened in 1937" sets up a past moment, and the ferries’ role came before it and continued up to it. That calls for the past perfect, "had been" (choice B). "Are" is present, "will be" is future, and "have been" connects the past to the present, but the ferries’ role ended in 1937.', keep('RW-FSS-139'))
X('RW-FSS-140', 'Several species of rare frogs breed only in the shallow pools of the coastal wetland.', '',
  'The habitat belongs to many frogs, so the blank needs a plural possessive: "frogs’" (choice B). "Frogs" shows no possession, and "frog’s’" and "frogs’s" are not standard forms.', keep('RW-FSS-140'))
X('RW-FSS-141', 'For three days, the lab’s sensors had recorded steady background radiation.', '',
  'With "neither … nor," the verb agrees with the nearer subject. Here that is "her two assistants," which is plural, so "were" (choice B) is correct. "Was," "has been," and "is" are singular forms that agree with "the lead researcher," the farther subject.', keep('RW-FSS-141'))
X('RW-FSS-142', 'Two hikers had been stranded on a ridge in the Cascade Mountains after a sudden snowstorm.', '',
  '"By the time the rescue team reached the stranded hikers" sets up a past moment, and the storm began earlier and continued up to it. That calls for the past perfect progressive, "had been raging" (choice D). "Raged" does not show that the storm continued up to the rescue, "has raged" connects to the present, and "will have raged" refers to the future.', keep('RW-FSS-142'))
X('RW-FSS-143', '', 'More than five hundred residents signed up during the first month.', finite('RW-FSS-143', '"The new community center"'), keep('RW-FSS-143'))
X('RW-FSS-145', 'A national agency asked twelve cities to measure fine-particle pollution for one year.', '',
  'The pronoun refers to "Each," which is singular, and the cities are things, so the singular possessive "its" (choice C) is correct. "Their" is plural, "it’s" means "it is," and "they’re" means "they are."', keep('RW-FSS-145'))
X('RW-FSS-147', '', 'It now stands in the central courtyard of the city’s art museum.',
  modifier('RW-FSS-147', 'Carved from a single block of marble', '"the statue"'), keep('RW-FSS-147'))
X('RW-FSS-148', '', 'The route connects two large apartment complexes directly to the high school.',
  'The subject is "The number," which is singular; "of students who take the bus to school" describes it. A singular subject needs a singular verb, and "since the new route was added" calls for the present perfect, so "has" (forming "has increased") is correct (choice B). "Have," "are," and "were" do not agree with the singular subject or do not form the needed verb.', keep('RW-FSS-148'))
X('RW-FSS-149', '', 'The experience convinced her to study veterinary medicine.',
  'The phrase "Last summer" places the action at a specific time in the past, so the simple past "took" (choice D) is correct. "Takes" is present, "will take" is future, and "has taken" (present perfect) is not used with a specific completed time.', keep('RW-FSS-149'))
X('RW-FSS-151', '', 'Executives decided that customers in each region were too loyal to the familiar names to change them.',
  'The brands belong to "the two companies," a plural noun, so the blank needs the plural possessive pronoun "their" (choice A). "Its" is singular, "it’s" means "it is," and "they’re" means "they are."', keep('RW-FSS-151'))
