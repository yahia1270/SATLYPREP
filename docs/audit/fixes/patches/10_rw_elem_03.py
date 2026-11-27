# Batch 10-03: elementary Command of Evidence items and Cross-Text "myth" pairs rewritten at SAT level.
P = {}
W = 'Elementary-level item rewritten at Digital SAT level: the claim now requires reasoning about the data or the texts, distractors are plausible misreadings, and the explanation and hints are complete.'
WC = 'Popular-myth Cross-Text pair with absurd distractors: distractors rewritten as plausible misreadings, prompt wording fixed, explanation completed.'
def S(code, passage, prompt, choices, key, body, hints, evidence=None, difficulty='medium', why=W):
    rwset(CUR, P, code, passage, choices, key, body, hints, evidence=evidence, prompt=prompt, difficulty=difficulty, why=why)
def tbl(title, head, rows):
    r = ' \\\\ '.join(f'\\text{{{a}}} & \\text{{{b}}} & \\text{{{c}}}' for a, b, c in rows)
    return f'{title}\n\n$$\\begin{{array}}{{|l|c|c|}}\\hline \\text{{{head[0]}}} & \\text{{{head[1]}}} & \\text{{{head[2]}}} \\\\ \\hline {r} \\\\ \\hline\\end{{array}}$$'
def tbl2(title, head, rows):
    r = ' \\\\ '.join(f'\\text{{{a}}} & \\text{{{b}}}' for a, b in rows)
    return f'{title}\n\n$$\\begin{{array}}{{|l|c|}}\\hline \\text{{{head[0]}}} & \\text{{{head[1]}}} \\\\ \\hline {r} \\\\ \\hline\\end{{array}}$$'
Q_TBL = 'Which choice most effectively uses data from the table to support the claim?'

claim = 'A student argues that an engineering elective the school introduced in 2023 drew students to the robotics club in particular, rather than increasing club participation in general.'
S('RW-COE-006', tbl('Student Club Membership', ['Club', '2022', '2024'], [('Chess', 18, 15), ('Drama', 34, 29), ('Robotics', 27, 41), ('Art', 22, 24)]) + '\n\n' + claim, Q_TBL,
  ['Drama had the most members of any club in 2022, with 34 students.',
   'Art club membership increased from 22 students in 2022 to 24 students in 2024.',
   'Robotics membership rose from 27 to 41, while every other club changed by 5 members or fewer.',
   'In 2024, the robotics club had more members than the chess and art clubs combined.'], 'C',
  'The claim is that the elective boosted robotics specifically, not club participation in general. Choice C supports both parts: robotics grew by 14 members, while the other clubs changed only slightly (chess −3, drama −5, art +2). Choice A describes 2022 alone and is about drama. Choice B shows a small increase in a different club, which if anything suggests a general trend. Choice D compares 2024 totals but shows no change over time, so it cannot show that anything drew students to robotics.',
  {'A': 'This describes the drama club in 2022 only; it says nothing about change in robotics membership.',
   'B': 'A small increase in the art club does not show that robotics in particular gained members.',
   'D': 'This compares clubs in a single year; it does not show any change after the elective was added.'},
  evidence=claim)
claim = 'A plant biologist hypothesizes that giving tomato plants more hours of light each day increases the amount of fruit they produce, not merely the height of their stems.'
S('RW-COE-007', claim, 'Which finding, if true, would most directly support the biologist’s hypothesis?',
  ['In a greenhouse experiment, plants given 12 hours of light per day produced about 40 percent more fruit by weight than otherwise identical plants given 8 hours.',
   'Tomato plants grown in sunny community gardens were taller on average than tomato plants grown in shaded community gardens.',
   'Plants given 12 hours of light per day used more water over the season than otherwise identical plants given 8 hours of light.',
   'Gardeners who grow tomatoes in full sun reported that their plants needed less fertilizer than plants grown in partial shade.'], 'A',
  'The hypothesis concerns fruit production, and it attributes the effect to hours of light. Choice A reports a controlled comparison in which more light led to more fruit, which directly supports the hypothesis. Choice B concerns height, which the hypothesis specifically sets aside, and compares gardens that may differ in many ways. Choice C concerns water use, and choice D concerns fertilizer; neither measures fruit.',
  {'B': 'The hypothesis is about fruit, not stem height, and the gardens may differ in more than sunlight.',
   'C': 'Water use does not show whether more light increases fruit production.',
   'D': 'Fertilizer needs say nothing about how much fruit the plants produce.'},
  evidence=claim)
psg = 'Many songbirds kept in cages become restless at night during migration season and hop toward the direction they would normally fly, a behavior known as Zugunruhe. An ornithologist hypothesizes that, for one species of warbler, the cue that triggers this autumn restlessness is the shortening of daylight rather than falling temperatures.'
S('RW-COE-008', psg, 'Which finding, if true, would most directly support the ornithologist’s hypothesis?',
  ['Warblers of this species begin migrating south earlier in years when autumn temperatures fall earlier than usual.',
   'Warblers kept indoors under artificially shortened daylight became restless and oriented southward, even though temperatures stayed constant.',
   'Warblers kept indoors under constant daylight became restless and oriented southward as temperatures were gradually lowered.',
   'Warblers of this species gain a large amount of body fat in late summer, before they begin their southward migration.'], 'B',
  'To support the idea that daylight, not temperature, triggers the restlessness, a finding must show the behavior responding to shorter days when temperature is held constant. Choice B does exactly that. Choices A and C link the behavior to falling temperatures, which supports the rival explanation. Choice D describes preparation for migration but does not identify what triggers it.',
  {'A': 'This links migration timing to temperature, the cue the hypothesis rules out.',
   'C': 'Here daylight was held constant and temperature changed, so this points to temperature as the cue.',
   'D': 'Gaining fat before migrating does not show whether daylight or temperature triggers the restlessness.'},
  evidence='An ornithologist hypothesizes that, for one species of warbler, the cue that triggers this autumn restlessness is the shortening of daylight rather than falling temperatures.')
claim = 'A meteorology student claims that a warm air mass moved through the region early in the week, causing temperatures to climb for two days in a row, peak on Wednesday, and then fall.'
S('RW-COE-009', tbl2('Daily High Temperatures (°C)', ['Day', 'High'], [('Monday', 18), ('Tuesday', 22), ('Wednesday', 25), ('Thursday', 21)]) + '\n\n' + claim, Q_TBL,
  ['Monday was the coolest day shown, with a high temperature of 18°C.',
   'Tuesday’s high temperature was 4 degrees warmer than Monday’s high.',
   'Thursday’s high of 21°C was warmer than Monday’s but cooler than Wednesday’s.',
   'The high rose from 18°C on Monday to 22°C on Tuesday and 25°C on Wednesday, then fell to 21°C on Thursday.'], 'D',
  'The claim describes a pattern: two days of rising temperatures, a peak on Wednesday, and then a decline. Choice D reports all four values and shows that full pattern. Choice A identifies only the coolest day. Choice B shows one day of warming but not the second rise, the peak, or the decline. Choice C compares Thursday with two other days but does not show the two-day climb.',
  {'A': 'This identifies the coolest day but does not show the rise, the peak, or the decline.',
   'B': 'This shows only one day of warming; the claim describes two days of rising temperatures, a peak, and a drop.',
   'C': 'This compares Thursday with other days but does not show temperatures climbing for two days in a row.'},
  evidence=claim)
psg = 'After a paper mill on the Tamsin River closed in 2015, phosphate levels in the river declined. Some residents credit a regional rule, adopted the same year, that limited fertilizer runoff from farms. Environmental scientists, however, claim that the mill’s closure itself caused most of the improvement.'
S('RW-COE-010', psg, 'Which finding, if true, would most directly support the scientists’ claim?',
  ['Phosphate levels in the river were lower in 2020 than in 2010 at every monitoring station along the river.',
   'Before it closed in 2015, the mill employed about 300 people from towns along the river.',
   'After 2015, more residents reported using the river for kayaking and fishing than in earlier years.',
   'After 2015, phosphate levels fell sharply at stations downstream of the mill but stayed roughly constant at stations upstream.'], 'D',
  'To credit the mill rather than the farm rule, a finding must separate the two possible causes. The mill could only affect water downstream of it, while farm runoff would affect the river more broadly. Choice D shows improvement only downstream of the mill, which points to the mill’s closure. Choice A shows a general decline that either cause could explain. Choice B is about employment, and choice C reports more recreational use, which does not identify a cause.',
  {'A': 'A decline at every station could be explained by the farm rule just as well as by the mill’s closure.',
   'B': 'The number of mill workers says nothing about what reduced phosphate levels.',
   'C': 'More kayaking and fishing does not show which change reduced pollution.'},
  evidence='Environmental scientists, however, claim that the mill’s closure itself caused most of the improvement.')
claim = 'A school nutrition committee claims that more surveyed students chose bananas than chose grapes and oranges combined.'
S('RW-COE-011', tbl2('Favorite Fruit of Surveyed Students', ['Fruit', 'Students'], [('Apples', 24), ('Bananas', 31), ('Grapes', 18), ('Oranges', 12)]) + '\n\n' + claim, Q_TBL,
  ['Bananas were chosen by 31 students, compared with a combined 30 students for grapes and oranges.',
   'Apples were chosen by 24 students, which is twice the number who chose oranges.',
   'Grapes and oranges were chosen by a combined total of 30 surveyed students.',
   'Bananas were the most popular fruit in the survey, chosen by 31 students.'], 'A',
  'The claim compares bananas with grapes and oranges combined. Choice A gives both numbers (31 versus 18 + 12 = 30) and shows that bananas were chosen by more students. Choice C gives only the combined total, and choice D gives only the banana total, so neither makes the comparison. Choice B compares two other fruits.',
  {'B': 'This compares apples with oranges; the claim is about bananas versus grapes and oranges combined.',
   'C': 'This gives only the combined total for grapes and oranges, without the banana total to compare it with.',
   'D': 'Being the most popular fruit does not show that bananas outnumbered grapes and oranges combined.'},
  evidence=claim)
psg = 'In 2022, the city of Linwood installed protected bike lanes on Avenue A, separating cyclists from car traffic with concrete barriers. That same year, a citywide campaign also encouraged residents to cycle more. Urban planners claim that the protected lanes, not the campaign, were mainly responsible for the increase in cycling on Avenue A.'
S('RW-COE-012', psg, 'Which finding, if true, would most directly support the planners’ claim?',
  ['Bicycle counts on Avenue A doubled in the year after the lanes were installed, while counts on similar streets without new lanes stayed about the same.',
   'Bicycle counts increased by about the same percentage on nearly every street in Linwood during the year the lanes were installed.',
   'Most residents surveyed after the campaign said they supported adding protected bike lanes to more of the city’s streets.',
   'Car traffic on Avenue A decreased slightly after the lanes were installed, as some drivers chose other routes.'], 'A',
  'To credit the lanes rather than the citywide campaign, a finding must show more cycling where the lanes were built than on comparable streets that experienced only the campaign. Choice A shows exactly that contrast. Choice B shows a citywide increase, which points to the campaign. Choice C reports opinions about future lanes, and choice D concerns car traffic; neither shows what caused the rise in cycling.',
  {'B': 'An equal increase across the city suggests the campaign, not the Avenue A lanes, drove the change.',
   'C': 'Support for more lanes does not show what caused the increase in cycling on Avenue A.',
   'D': 'A change in car traffic does not show why cycling increased.'},
  evidence='Urban planners claim that the protected lanes, not the campaign, were mainly responsible for the increase in cycling on Avenue A.')
claim = 'A librarian claims that the student who read the most books over the summer read more books than the two students who read the fewest books combined.'
S('RW-COE-013', tbl2('Books Read Over the Summer', ['Student', 'Books'], [('Ana', 7), ('Ben', 4), ('Cara', 10), ('Dev', 5)]) + '\n\n' + claim, Q_TBL,
  ['Dev read 5 books over the summer, which was one more book than Ben read.',
   'Cara read 10 books, while Ben and Dev, who read the fewest, read 9 books combined.',
   'Ana and Cara read a combined total of 17 books over the summer.',
   'Cara read the most books of the four students, with a total of 10 books.'], 'B',
  'The claim compares the top reader with the two lowest readers combined. Cara read the most (10), and Ben and Dev read the fewest (4 + 5 = 9), so choice B makes the comparison and supports the claim. Choice D identifies the top reader but gives nothing to compare her total with. Choice A compares the two lowest readers with each other, and choice C combines the two highest readers.',
  {'A': 'This compares Dev with Ben; the claim compares the top reader with the two lowest readers combined.',
   'C': 'This combines the two highest readers, which is not the comparison in the claim.',
   'D': 'This identifies the top reader but does not compare her total with the two lowest readers combined.'},
  evidence=claim)

Q_CTC = 'Based on the texts, how would the author of Text 2 most likely respond to the belief described in Text 1?'
S('RW-CTC-004',
  'Text 1\nIn the 1970s, the pediatric allergist Benjamin Feingold proposed that certain food additives trigger hyperactivity in some children, and popular accounts soon extended the idea to sugar. Many parents still report that their children become noticeably restless after eating sweets.\n\nText 2\nIn controlled studies in which neither children nor parents knew who had received sugar, children given sugar behaved no differently from children given a sugar-free substitute. In one study, mothers who were told that their sons had eaten sugar rated the boys as more hyperactive, even though the boys had actually received the substitute.',
  Q_CTC,
  ['By arguing that sugar affects only children whose parents already expect them to become hyperactive',
   'By agreeing that sugar causes hyperactivity but noting that the effect is smaller than parents report',
   'By claiming that the sugar-free substitute, rather than sugar, explains the restlessness parents report',
   'By suggesting that the parents’ reports may reflect their expectations rather than any effect of sugar'], 'D',
  'Text 2 reports that sugar had no measurable effect in controlled studies and that parents who believed their children had eaten sugar rated them as more hyperactive anyway. The author would therefore suggest that the belief in Text 1 reflects parents’ expectations, as in choice D. Choice A misreads the expectation finding as an effect of sugar on certain children. Choice B contradicts the finding of no difference. Choice C blames the substitute, but the children given it behaved the same as those given sugar.',
  {'A': 'Text 2 found that the children’s behavior did not change; only the parents’ ratings changed.',
   'B': 'Text 2 reports no difference at all between children given sugar and those given the substitute.',
   'C': 'Text 2 does not suggest that the substitute causes restlessness; behavior was the same in both groups.'},
  evidence='In one study, mothers who were told that their sons had eaten sugar rated the boys as more hyperactive, even though the boys had actually received the substitute.', why=WC)
S('RW-CTC-005',
  'Text 1\nA long-standing popular account holds that camels store water in their humps, drawing on this reserve to cross deserts for days without drinking.\n\nText 2\nA camel’s hump actually stores fat, which the animal can break down for energy when food is scarce. Camels endure long periods without drinking because their bodies conserve water unusually well: their kidneys produce highly concentrated urine, and their body temperature can rise several degrees during the day before they begin to sweat.',
  Q_CTC,
  ['By agreeing that the hump helps camels survive without water but disputing that it can store fat',
   'By explaining that the hump stores fat and that camels survive without drinking by conserving water',
   'By arguing that the hump stores water or fat depending on how much food a camel has recently eaten',
   'By noting that camels make up for losing water through sweating by drinking more often than other animals'], 'B',
  'Text 2 directly corrects the belief in Text 1: the hump stores fat, and camels go without drinking because their bodies conserve water. Choice B states both points. Choice A reverses Text 2’s explanation of what the hump stores. Choice C invents a hump that switches between water and fat. Choice D contradicts Text 2, which says camels delay sweating and go long periods without drinking.',
  {'A': 'Text 2 says the hump stores fat; it does not credit the hump with helping camels go without water.',
   'C': 'Text 2 says the hump stores fat and never suggests it can store water.',
   'D': 'Text 2 says camels conserve water and go long periods without drinking, not that they drink more often.'},
  evidence='A camel’s hump actually stores fat, which the animal can break down for energy when food is scarce.', why=WC)
S('RW-CTC-006',
  'Text 1\nAccording to a saying repeated for centuries, ostriches bury their heads in the sand when they are frightened, as if they could hide from danger simply by not seeing it.\n\nText 2\nBiologists who study ostriches have never observed the behavior. They suggest that the belief may have arisen because ostriches lay their eggs in shallow pits dug into the ground and repeatedly lower their heads into the nest to turn the eggs, which from a distance can look like burying.',
  'Based on the texts, how would the biologists in Text 2 most likely respond to the claim in Text 1?',
  ['By arguing that ostriches lower their heads mainly to hide their eggs from approaching predators',
   'By rejecting the claim and offering an explanation of how the misunderstanding may have begun',
   'By agreeing that ostriches hide their heads but arguing that they do so only when guarding nests',
   'By claiming that the behavior described in Text 1 occurs mainly among young ostriches in the wild'], 'B',
  'The biologists say the behavior has never been observed and propose that people mistook ostriches turning their eggs for head-burying. Choice B captures both moves. Choice A misstates why the birds lower their heads (to turn the eggs, not to hide them). Choice C has the biologists partly agree with the claim, which they reject. Choice D invents a distinction about young birds that the texts never make.',
  {'A': 'Text 2 says ostriches lower their heads to turn their eggs, not to hide them from predators.',
   'C': 'The biologists reject the claim entirely; they do not agree that ostriches hide their heads.',
   'D': 'Text 2 says the behavior has never been observed, in young birds or adults.'},
  evidence='They suggest that the belief may have arisen because ostriches lay their eggs in shallow pits dug into the ground and repeatedly lower their heads into the nest to turn the eggs, which from a distance can look like burying.', why=WC)
S('RW-CTC-007',
  'Text 1\nThe matador’s red cape has long been associated with the idea that the color red enrages bulls and provokes them to charge.\n\nText 2\nCattle are dichromats: they have only two types of color receptors and cannot distinguish red from green. In experiments in which capes of different colors were held still or waved, bulls charged at moving capes regardless of color and largely ignored still ones, indicating that it is the motion of the cape, not its color, that provokes them.',
  Q_CTC,
  ['By arguing that bulls are actually provoked more by green capes than by red ones',
   'By agreeing that red provokes bulls but adding that the cape must also be moving',
   'By explaining that bulls react to the motion of a cape rather than to its color',
   'By claiming that bulls cannot see the cape at all and respond only to its sound'], 'C',
  'Text 2 reports that bulls charged moving capes of any color and ignored still ones, concluding that "it is the motion of the cape, not its color, that provokes them." Choice C states this response. Choice A invents a preference for green, which bulls cannot even distinguish from red. Choice B keeps the role of red that Text 2 rejects. Choice D contradicts the finding that bulls responded to what they saw moving.',
  {'A': 'Text 2 says bulls cannot distinguish red from green, so they could not prefer one over the other.',
   'B': 'Text 2 found that color did not matter, so the author would not agree that red provokes bulls.',
   'D': 'Text 2 says bulls charge at moving capes, which shows that they can see them.'},
  evidence='In experiments in which capes of different colors were held still or waved, bulls charged at moving capes regardless of color and largely ignored still ones, indicating that it is the motion of the cape, not its color, that provokes them.', why=WC)
