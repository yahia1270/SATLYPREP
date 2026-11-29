# Batch 12-14: last short-passage / thin-explanation items (Transitions, Text Structure, Words in Context).
P = {}
MEAN = {'similarly': 'a parallel or similar idea', 'likewise': 'a parallel or similar idea', 'for example': 'an example of the previous point',
        'for instance': 'an example of the previous point', 'in other words': 'a restatement of the previous point', 'therefore': 'a consequence of the previous point',
        'thus': 'a consequence of the previous point', 'accordingly': 'a consequence of the previous point', 'however': 'a contrast with the previous point',
        'in contrast': 'a contrast with the previous point', 'on the contrary': 'a direct contradiction of the previous point', 'nevertheless': 'that something happens despite the previous point',
        'instead': 'a replacement or alternative', 'meanwhile': 'a separate event happening at the same time', 'indeed': 'emphasis that confirms the previous point',
        'yet': 'a contrast with the previous point', 'as a result': 'a consequence of the previous point'}
def word(c, L): return CUR[c]['choice' + L].strip().rstrip(',').strip()
def T(code, relation, fit, pre='', post=''):
    k = CUR[code]['correctChoice']; kw = word(code, k)
    hints = {L: f'"{word(code, L)}" signals {MEAN.get(word(code, L).lower(), "a different relationship")}, but {fit}.' for L in 'ABCD' if L != k}
    rwext(CUR, P, code, pre, post, f'{relation} "{kw}" (choice {k}) signals that relationship. The other choices signal relationships that the text does not have.', hints)

T('RW-TRN-112', 'The first sentence describes a problem (towns kept different local times), and the second describes how railroads solved it.', 'the second sentence describes a solution to the problem in the first')
T('RW-TRN-113', 'The novel received mixed reviews at first, yet it later became widely taught; the second sentence is true despite the first.', 'the novel’s later success came despite its mixed reception')
T('RW-TRN-114', 'After the theater burned down, its owners rebuilt it the next year; the blank describes their refusal to be discouraged by the fire.', 'the rebuilding shows the owners were not discouraged by the fire')
T('RW-TRN-115', 'Most metals are solid at room temperature, but mercury is a liquid; the second sentence describes an exception.', 'mercury differs from most metals')
T('RW-TRN-116', 'Cheaper books led to more people reading; the second sentence describes an effect that followed from the first.', 'rising literacy followed from cheaper books')
T('RW-TRN-117', 'The first sentence describes how early vaccines were made, and the second gives Jenner’s work as a specific example.', 'Jenner’s work is an example of the method just described')
T('RW-TRN-118', 'The first sentence says many desert animals stay underground during the day, and the second gives the fennec fox as an example.', 'the fennec fox is an example of the general pattern')
T('RW-TRN-119', 'Critics argue that games encourage isolation, but the second sentence presents evidence that they can strengthen social connections.', 'the evidence runs counter to the critics’ argument')
T('RW-TRN-120', 'Each coral polyp is tiny, yet colonies build enormous reefs; the second sentence is true despite the first.', 'the reefs are enormous despite how small each polyp is')
T('RW-TRN-121', 'The text moves from the Spanish encountering new crops to those crops spreading worldwide over a long period afterward.', 'the crops spread gradually over the following centuries')
T('RW-TRN-122', 'Astronomers believed Earth was the center of the universe, but Copernicus proposed a Sun-centered model; the second sentence contradicts the first.', 'Copernicus’s model contradicted the earlier belief')
T('RW-TRN-123', 'The city banned plastic bags, and afterward the number of bags found on beaches fell; the second sentence describes what followed.', 'the drop in bags followed the ban')
T('RW-TRN-124', 'Scientists once classified fungi as plants, but genetic studies showed they are closer to animals; the second sentence contradicts the first.', 'the genetic studies contradicted the earlier classification')
T('RW-TRN-133', 'Penguins cannot fly; in place of flight, their wings serve as flippers for swimming.', 'the flippers serve penguins in place of flight', pre='Unlike most birds, penguins are built for life in the water rather than in the air.')
T('RW-TRN-136', 'The population doubled, and demand for schools, roads, and housing rose as a consequence.', 'rising demand followed from the population growth', post='The city responded by opening three new schools and widening its main roads.')

def W(code, pre, post, body):
    hints = {L: CUR[code]['hint' + L] for L in 'ABCD' if L != CUR[code]['correctChoice']}
    rwext(CUR, P, code, pre, post, body, hints)
rwext(CUR, P, 'RW-TSP-041', '', '',
  'The text names a very common word, traces where it came from (an 1839 Boston newspaper), and explains the joke behind it. Its main purpose is to explain the origin of a common expression, as choice A states. Choice B invents a comparison with other languages, choice C describes printing methods the text never discusses, and choice D attributes usage advice that the text does not give.',
  {'B': 'The text does not discuss other languages.', 'C': 'The text mentions a newspaper but does not describe how newspapers were printed.', 'D': 'The text explains where "OK" came from; it gives no advice about using it.'})
W('RW-WIC-004', 'Many textbooks introduce chemical bonding with dense diagrams and unfamiliar vocabulary.', '',
  'The sentence says the explanation was so clear that even students with no chemistry background could follow it. "Lucid," meaning clear and easy to understand, fits (choice C). "Brief" describes length, not clarity. "Tentative" means uncertain. "Technical" would make the explanation harder, not easier, for beginners.')
W('RW-WIC-005', '', 'Within a week, every affected family had a place to stay.',
  'Neighbors brought food, blankets, and tools, which shows plentiful help. "Generous" (choice C) fits. "Limited" contradicts the amount of help, "delayed" is not supported by the text, and "reluctant" contradicts the eagerness the actions show.')
W('RW-WIC-007', '', 'Within a year, the book had been translated into twelve languages.',
  'Critics praised the novel’s characters and plot, so the reviews were positive. "Favorable" (choice C) fits. "Mixed" would require some criticism, "few" describes number rather than content, and "hostile" is the opposite of praise.')
W('RW-WIC-012', 'Using records of the comet’s earlier passes, the astronomer calculated when it would next be visible from Earth.', '',
  'The comet appeared on the exact night she predicted, so her prediction was correct. "Accurate" (choice A) fits. "Doubtful" contradicts the outcome, "vague" contradicts the precise date, and "premature" suggests the prediction was made too early, which the text does not say.')
W('RW-WIC-014', 'The bakery bakes a limited number of loaves each morning and does not make more once they are gone.', '',
  'If the bread sells out by noon, afternoon customers usually find none left, so they are likely let down. "Disappointed" (choice D) fits. "Delighted" is the opposite reaction, "generous" is unrelated, and "early" contradicts the fact that they arrive in the afternoon.')
W('RW-WIC-015', '', 'They also packed extra food and a satellite phone in case of emergencies.',
  'The explorers expected the crossing might take longer than planned, so they would carry more than enough water. "Ample," meaning plentiful, fits (choice A). "Scarce" is the opposite, "spoiled" is unsupported, and "decorative" does not describe water supplies.')
W('RW-WIC-016', 'The telescope’s mirror is several times larger than any previously launched into space.', '',
  'The telescope is meant to find planets that older instruments could not see, so it will discover or notice them. "Detect" (choice D) fits. A telescope cannot "destroy" or "create" planets, and "ignore" is the opposite of its purpose.')
W('RW-WIC-040', 'The team’s first five test flights ended in crashes within seconds of takeoff.', '',
  'The engineers kept revising their design after every failure until it succeeded, which shows they were not discouraged. "Undaunted," meaning not discouraged by difficulty, fits (choice B). "Indecisive" contradicts their steady revisions, "resigned" suggests giving up, and "complacent" suggests self-satisfaction that would stop them from improving.')
W('RW-WIC-045', '', 'The footage became the most important evidence at the trial.',
  'The footage showed events "exactly as she had described," so it confirmed her account. "Corroborated," meaning supported or confirmed, fits (choice C). "Fabricated" means invented, "exaggerated" means overstated, and "contradicted" is the opposite of what the footage did.')
rwext(CUR, P, 'RW-WIC-057', '', '',
  'Burrows let tortoises escape extreme heat, so they protect the animals. "Shield," meaning protect, fits (choice C). "Expose" is the opposite, "distract" makes no sense here, and "separate" lacks the sense of protection that the context requires.',
  {L: CUR['RW-WIC-057']['hint' + L] for L in 'ABD'})
W('RW-WIC-152', '', 'Engineers spent the next six months redesigning its cooling system.',
  'The prototype overheated and had to be restarted several times an hour, so it could not be depended on. "Unreliable" (choice D) fits. "Portable," "elegant," and "affordable" describe size, design, and cost, none of which the sentence discusses.')
W('RW-WIC-154', '', 'Their work allowed most families to return home within a month.',
  'The volunteers cleared mud and repaired roads, which fixed the damage. "Remedy," meaning set right, fits (choice A). "Ignore" and "worsen" are the opposite of their actions, and "predict" does not fit damage that had already happened.')
W('RW-WIC-160', '', 'The ferry reached the far shore on schedule, and the storm did not arrive until that evening.',
  'The captain assured passengers that the crossing would be smooth despite the warnings, which shows certainty. "Confident" (choice D) fits. "Anxious" contradicts the reassurance, "furious" is unsupported, and "silent" contradicts the fact that the captain spoke to passengers.')
W('RW-WIC-166', '', 'Detailed maps of Mars became possible only after spacecraft began photographing the planet up close.',
  'Because early telescopes produced blurry images, astronomers could make only rough, unrefined observations. "Crude" (choice B) fits. "Precise" is the opposite, "frequent" concerns how often rather than how well, and "secret" is unsupported.')
W('RW-WIC-184', 'The landscape architect wanted visitors to discover the garden gradually rather than all at once.', '',
  'In the sentence, the design is meant to "draw" visitors along a path, guiding them through the garden. "Lead" (choice D) captures this meaning. "Sketch," "tie," and "pull out" are other meanings of "draw" that do not fit guiding people along a path.')
W('RW-WIC-186', 'The two technology companies had been negotiating a merger since the previous spring.', '',
  'The companies negotiated and reached "terms that both could accept," meaning the conditions of their deal. "Conditions of an agreement" (choice C) fits. "Words," "periods of time," and "relationships" are other meanings of "terms" that do not fit the result of a negotiation.')
W('RW-WIC-190', 'After two minor accidents, the construction company updated its safety policies.', '',
  'The leader wants everyone to comply with the new rules, which require helmets. "Follow" (choice B) captures that meaning of "observe." "Watch" and "notice" refer to seeing rather than obeying, and "celebrate" fits observing a holiday, not a rule.')
W('RW-WIC-192', 'Strong winds had pushed the wildfire toward a neighborhood at the edge of the forest.', '',
  'The firefighters stopped the fire from spreading before it reached the houses, so "check" means stop. "Halt" (choice B) fits. "Examine," "mark," and "pay for" are other meanings of "check" that do not fit stopping a fire.')
W('RW-WIC-194', 'Historians have argued for decades about why the ancient city was abandoned.', '',
  'The evidence did little to end the debate and instead raised new questions, so "settle" means bring to an end or decide. "Resolve" (choice A) fits. "Colonize," "calm down," and "sink" are other meanings of "settle" that do not fit ending a debate.')
