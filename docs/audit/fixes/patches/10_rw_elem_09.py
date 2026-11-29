# Batch 10-09: last elementary Transitions items and the elementary Text Structure and Purpose items.
P = {}
W = 'Elementary-level item rewritten at Digital SAT level with an academic text, plausible distractors of similar length, a full explanation and specific hints.'
def S(code, passage, prompt, choices, key, body, hints, difficulty='easy', evidence=None):
    rwset(CUR, P, code, passage, choices, key, body, hints, prompt=prompt, difficulty=difficulty, evidence=evidence, why=W)
QT = 'Which choice completes the text with the most logical transition?'
def h(word, why): return f'"{word}" {why}'

S('RW-TRN-036', 'During flight, a hummingbird’s heart can beat more than 1,200 times per minute, and its metabolism is among the fastest of any animal. ______ a hummingbird must feed every ten to fifteen minutes during the day, visiting hundreds of flowers to take in enough nectar to fuel its body.', QT,
  ['However,', 'Instead,', 'In contrast,', 'Therefore,'], 'D',
  'The first sentence describes a cause (an extremely fast metabolism), and the second describes what follows from it (the bird must eat very often). "Therefore" signals that the second idea is a consequence of the first.',
  {'A': h('However', 'signals a contrast, but frequent feeding is what a fast metabolism would require.'), 'B': h('Instead', 'signals a replacement, but frequent feeding follows from the fast metabolism rather than replacing it.'), 'C': h('In contrast', 'signals a difference, but the second sentence is a consequence of the first.')})
S('RW-TRN-037', 'Nearly all mammals give birth to live young. The platypus of eastern Australia, ______ lays leathery eggs, which the female incubates by curling her body around them in a burrow.', QT,
  ['therefore,', 'similarly,', 'for example,', 'however,'], 'D',
  'The first sentence states the rule for mammals (live birth), and the second describes a mammal that breaks the rule (it lays eggs). "However" signals this contrast.',
  {'A': h('Therefore', 'signals a conclusion, but laying eggs does not follow from the fact that most mammals give live birth.'), 'B': h('Similarly', 'signals a likeness, but the platypus differs from other mammals.'), 'C': h('For example', 'would make the platypus an example of live birth, but it is an exception.')})
S('RW-TRN-038', 'Between 2010 and 2020, the population of the suburb nearly doubled as new housing developments opened near the commuter rail line. ______ the school district built two new elementary schools and expanded its bus routes to reach the new neighborhoods.', QT,
  ['As a result,', 'However,', 'Instead,', 'For example,'], 'A',
  'The first sentence describes rapid population growth, and the second describes the school district’s response to it. "As a result" signals that the new schools and bus routes were a consequence of the growth.',
  {'B': h('However', 'signals a contrast, but building schools is the expected response to a growing population.'), 'C': h('Instead', 'signals a replacement, but the new schools followed from the growth rather than replacing anything.'), 'D': h('For example', 'introduces an illustration, but the new schools are a response to the growth, not an example of it.')})
S('RW-TRN-039', 'The restaurant buys nearly all of its ingredients from producers within fifty kilometers. ______ its flour is milled from wheat grown on a farm just outside the city, and its cheese comes from a dairy in the next valley.', QT,
  ['However,', 'For example,', 'Therefore,', 'Instead,'], 'B',
  'The first sentence makes a general claim about local sourcing, and the second gives specific cases (flour and cheese) that illustrate it. "For example" introduces those illustrations.',
  {'A': h('However', 'signals a contrast, but the local flour and cheese support the first sentence.'), 'C': h('Therefore', 'signals a conclusion, but the flour and cheese are instances of the claim, not conclusions drawn from it.'), 'D': h('Instead', 'signals a replacement, but the second sentence illustrates the first rather than replacing it.')})
S('RW-TRN-040', 'After a week of heavy rain in the hills upstream, the river rose more than four meters above its normal level. ______ officials closed several roads along its banks and opened emergency shelters for nearby residents.', QT,
  ['For example,', 'Similarly,', 'As a result,', 'However,'], 'C',
  'The first sentence describes the rising river, and the second describes actions taken because of it. "As a result" signals that the road closures and shelters were a consequence of the flooding.',
  {'A': h('For example', 'introduces an illustration, but the road closures were a response to the flooding, not an example of it.'), 'B': h('Similarly', 'signals a parallel event, but the closures were caused by the flooding.'), 'D': h('However', 'signals a contrast, but closing roads is the expected response to a flood.')})
S('RW-TRN-041', 'Most frogs lay their eggs directly in ponds or streams. ______ the glass frogs of Central and South America lay their eggs on the undersides of leaves hanging over streams; when the tadpoles hatch, they drop into the water below.', QT,
  ['For instance,', 'Therefore,', 'Similarly,', 'However,'], 'D',
  'The first sentence describes what most frogs do (lay eggs in water), and the second describes frogs that do something different (lay eggs on leaves above water). "However" signals this contrast.',
  {'A': h('For instance', 'would make glass frogs an example of laying eggs in water, but they lay eggs on leaves.'), 'B': h('Therefore', 'signals a conclusion, but glass frogs’ behavior does not follow from what most frogs do.'), 'C': h('Similarly', 'signals a likeness, but glass frogs behave differently from most frogs.')})

QS = 'Which choice best describes the overall structure of the text?'
QP = 'Which choice best states the main purpose of the text?'
S('RW-TSP-004', 'For most of the nineteenth century, every lighthouse along the U.S. coast needed a keeper who lived on site, climbing the tower each evening to light the lamp and polishing the lens each morning. In the twentieth century, electric lights, automatic timers, and remote sensors gradually took over these tasks. By 1990, nearly every U.S. lighthouse had been automated, and the job of resident keeper had all but disappeared.', QS,
  ['It traces how a once-common job changed and largely disappeared as technology took over its tasks.',
   'It explains how lighthouse lenses and electric lamps work together to project light over long distances.',
   'It compares the duties of lighthouse keepers in the United States with those of keepers in other countries.',
   'It argues that automated lighthouses are less reliable than lighthouses that have resident keepers.'], 'A',
  'The text moves through time: it describes the keeper’s duties in the nineteenth century, explains that technology took over those duties in the twentieth century, and ends by noting that the job had nearly disappeared by 1990. Choice A describes this structure. Choice B treats a detail (lenses and lamps) as the subject. Choice C invents a comparison with other countries. Choice D attributes an argument that the text never makes.',
  {'B': 'Lenses and lamps are mentioned only as part of the keeper’s duties; the text does not explain how they work.', 'C': 'The text discusses only U.S. lighthouses.', 'D': 'The text does not evaluate whether automated lighthouses are reliable.'})
S('RW-TSP-005', 'Chameleons are often said to change color in order to blend in with their surroundings. Biologists who study the lizards have found that this is not the main reason. Male veiled chameleons, for example, brighten dramatically when confronting rivals, and many species darken in the cool morning to absorb more heat. Color change, the researchers conclude, serves chiefly for communication and for regulating body temperature.', QP,
  ['To argue that chameleons change color only when the air temperature drops',
   'To explain how pigment cells in a chameleon’s skin produce different colors',
   'To describe how chameleons use camouflage to hide from predators and prey',
   'To correct a common belief about why chameleons change color'], 'D',
  'The text opens with a popular belief (chameleons change color to blend in), states that biologists have found otherwise, and offers examples of the real purposes: communication and temperature control. Its main purpose is to correct the belief, as in choice D. Choice A overstates the temperature example. Choice B is not addressed; the text never explains how color is produced. Choice C repeats the belief the text argues against.',
  {'A': 'Temperature is one of two purposes the text gives; communication is the other.', 'B': 'The text explains why chameleons change color, not how their skin produces color.', 'C': 'The text says camouflage is not the main reason chameleons change color.'})
S('RW-TSP-006', 'The Mid-Autumn Festival, held on the fifteenth day of the eighth month of the lunar calendar, is celebrated in China, Vietnam, and other parts of East Asia. Families gather to admire the full moon and share mooncakes, round pastries often filled with lotus-seed or sweet bean paste. The cakes’ round shape, like the full moon itself, symbolizes reunion, which is why the festival is a time when relatives who live far apart try to return home.', QP,
  ['To explain how mooncakes are baked and why their fillings differ by region',
   'To describe a festival and explain the meaning behind one of its traditions',
   'To compare the ways the festival is celebrated in China and in Vietnam',
   'To argue that the festival has become less focused on family than it once was'], 'B',
  'The text describes the Mid-Autumn Festival (when and where it is celebrated and what families do) and then explains what the round mooncakes symbolize. Choice B captures both parts. Choice A focuses on baking and regional fillings, which the text does not discuss. Choice C invents a comparison between countries. Choice D attributes an argument the text does not make; it presents reunion as central to the festival.',
  {'A': 'The text mentions fillings but gives no baking steps or regional differences.', 'C': 'The text names several countries but does not compare how they celebrate.', 'D': 'The text presents family reunion as central to the festival, not as fading.'})
S('RW-TSP-007', 'When a foraging ant finds food, it lays a trail of chemicals called pheromones on its way back to the nest. Other ants follow the trail, adding more pheromone as they go. Because ants on a shorter route complete more trips in the same amount of time, pheromone builds up faster on that route, and it soon attracts most of the colony’s foragers. Computer scientists have borrowed this strategy to design programs that find efficient routes through networks.', QP,
  ['To compare the foraging strategies of ants with those of other social insects',
   'To argue that ant colonies solve problems more efficiently than computer programs',
   'To explain how a simple behavior allows ant colonies to find short routes to food',
   'To describe how ants divide work between foragers and the ants that stay in the nest'], 'C',
  'Most of the text explains how pheromone trails work and why they lead a colony to the shortest route; the final sentence notes that computer scientists have borrowed the idea. Choice C states this purpose. Choice A invents a comparison with other insects. Choice B misreads the last sentence, which says programmers borrowed the strategy, not that ants outperform computers. Choice D introduces a division of labor the text never discusses.',
  {'A': 'The text discusses only ants.', 'B': 'The text says computer scientists borrowed the ants’ strategy; it does not rank ants above computers.', 'D': 'The text does not discuss how work is divided within a colony.'})
S('RW-TSP-008', 'Bats are often described as blind, a belief reflected in the expression "blind as a bat." In fact, every bat species can see, and many fruit bats rely heavily on vision to find food. Even bats that hunt by echolocation use their eyes to navigate over long distances, and some species can detect ultraviolet light.', QS,
  ['It presents a popular belief and then offers evidence that the belief is mistaken.',
   'It compares how fruit bats and insect-eating bats use echolocation to find food.',
   'It describes an experiment on bat vision and explains why its results were unexpected.',
   'It explains how a common expression about bats came to be used in English.'], 'A',
  'The first sentence presents the belief that bats are blind, and the rest of the text gives evidence against it: all bats can see, fruit bats rely on vision, and even echolocating bats use their eyes. Choice A describes this structure. Choice B misstates the comparison; the text contrasts vision use, not echolocation. Choice C invents an experiment. Choice D treats the expression as the subject, but the text never explains its origin.',
  {'B': 'The text does not compare how different bats use echolocation; it focuses on their vision.', 'C': 'The text does not describe a particular experiment.', 'D': 'The expression is mentioned only to illustrate the belief; its history is not discussed.'})
S('RW-TSP-009', 'The Sahara is the largest hot desert in the world, covering about 9.2 million square kilometers of North Africa. That is nearly the area of the entire United States. Yet despite its enormous size, the Sahara is home to only about two million people, most of whom live near oases or along its edges.',
  'Which choice best describes the function of the second sentence in the overall structure of the text?',
  ['It contradicts the figure for the Sahara’s size given in the first sentence.',
   'It helps the reader grasp the size given in the first sentence by comparing it with a familiar area.',
   'It introduces the population figure that the third sentence goes on to explain.',
   'It explains why few people live in the Sahara despite its enormous size.'], 'B',
  'The first sentence gives the Sahara’s area as a number, and the second compares that area with the United States, making the number easier to imagine. Choice B describes this function. Choice A is wrong because the comparison supports the figure. Choice C misplaces the population figure, which appears only in the third sentence. Choice D describes no sentence in the text; the text notes the small population but does not explain it.',
  {'A': 'The comparison supports the size given in the first sentence rather than contradicting it.', 'C': 'The second sentence is about area; the population figure appears in the third sentence.', 'D': 'The second sentence compares sizes; it does not explain the small population.'}, difficulty='medium')
S('RW-TSP-010', 'Stretching more than 2,300 kilometers along the coast of northeastern Australia, the Great Barrier Reef is the largest coral reef system on Earth. It is made up of nearly 3,000 individual reefs and supports some 1,600 species of fish. The reef is so large that it can be seen from low Earth orbit, and in 1981 it was named a World Heritage Site.', QP,
  ['To compare the Great Barrier Reef with other large coral reef systems around the world',
   'To argue that the reef needs stronger protection from tourism and commercial fishing',
   'To explain how coral reefs grow and why some of them become so large',
   'To present notable facts that convey the scale and importance of a natural feature'], 'D',
  'Every sentence offers a notable fact about the reef: its length, the number of reefs and fish species it contains, its visibility from orbit, and its World Heritage status. Together these convey its scale and importance, as in choice D. Choice A invents a comparison. Choice B attributes an argument the text does not make. Choice C describes reef formation, which the text never explains.',
  {'A': 'The text discusses only the Great Barrier Reef.', 'B': 'The text presents facts; it does not argue for protection.', 'C': 'The text does not explain how coral reefs grow.'})
S('RW-TSP-011', 'An owl can rotate its head about 270 degrees in either direction. This flexibility makes up for a limitation: an owl’s eyes are tube-shaped and fixed in their sockets, so unlike a human, it cannot move its eyes to look to the side. Researchers have also found that special blood vessels in an owl’s neck keep blood flowing to the brain even when the head is turned sharply.',
  'Which choice best describes the function of the second sentence in the overall structure of the text?',
  ['It describes how owls locate prey by sound rather than by sight.',
   'It presents a limitation that the ability in the first sentence makes worse.',
   'It explains why the ability described in the first sentence is useful to owls.',
   'It introduces the blood vessels that the third sentence goes on to describe.'], 'C',
  'The first sentence describes the owl’s ability to rotate its head, and the second explains why that ability matters: the owl’s eyes cannot move, so turning the head is how it looks around. Choice C describes this function. Choice A introduces hunting by sound, which the text never mentions. Choice B reverses the relationship; the head rotation compensates for the limitation. Choice D misplaces the blood vessels, which appear only in the third sentence.',
  {'A': 'The text does not discuss how owls locate prey.', 'B': 'The head rotation makes up for the fixed eyes; it does not make the limitation worse.', 'D': 'The second sentence is about the owl’s eyes; the blood vessels are introduced in the third sentence.'}, difficulty='medium')
S('RW-TSP-012', 'Launched in April 1860, the Pony Express used relays of riders on fast horses to carry mail between St. Joseph, Missouri, and Sacramento, California, in about ten days, less than half the time required by stagecoach. Despite its speed, the service lasted only about eighteen months. The completion of the transcontinental telegraph in October 1861 allowed messages to cross the continent almost instantly, and the Pony Express shut down soon afterward.', QS,
  ['It describes a service, notes how briefly it lasted, and explains why it came to an end.',
   'It explains how the transcontinental telegraph worked and how long it took to build.',
   'It argues that the Pony Express was more reliable than the telegraph that replaced it.',
   'It follows a single rider’s journey across the country from Missouri to California.'], 'A',
  'The text first describes the Pony Express and its speed, then notes that it lasted only about eighteen months, and finally explains that the telegraph made it obsolete. Choice A describes this structure. Choice B treats the telegraph as the subject, but the text does not explain how it worked. Choice C attributes a judgment that the text never makes. Choice D invents a single rider’s story.',
  {'B': 'The telegraph is mentioned only as the reason the service ended; its workings are not explained.', 'C': 'The text does not compare the reliability of the two services.', 'D': 'The text describes the service as a whole, not one rider.'})
S('RW-TSP-013', 'Sea otters often float on their backs while eating, using their chests as tables. To get at the meat of hard-shelled prey such as clams and sea urchins, many otters carry a flat rock tucked under a fold of skin and pound the shells against it. Because few mammals other than primates are known to use tools, this behavior has drawn considerable attention from researchers who study the evolution of tool use.', QP,
  ['To explain how sea otters choose which rocks to carry and where they find them',
   'To compare the tool use of sea otters in detail with the tool use of primates',
   'To argue that sea otters are more intelligent than most other marine mammals',
   'To describe a notable behavior of sea otters and explain why it interests researchers'], 'D',
  'The text describes how sea otters use rocks to open shells and then explains why researchers find this behavior interesting: few mammals besides primates use tools. Choice D captures both parts. Choice A focuses on how otters choose rocks, which the text does not discuss. Choice B overstates the brief mention of primates. Choice C attributes a claim about intelligence that the text never makes.',
  {'A': 'The text does not explain how otters choose or find their rocks.', 'B': 'Primates are mentioned only to show that tool use is rare; the text does not compare them in detail.', 'C': 'The text does not make claims about sea otters’ intelligence.'})
S('RW-TSP-014', 'According to a familiar saying, lightning never strikes the same place twice. Tall structures, however, are struck again and again, because lightning tends to take the shortest path to the ground. The Empire State Building in New York City, for example, is hit by lightning roughly twenty to twenty-five times a year.',
  'Which choice best describes the function of the last sentence in the overall structure of the text?',
  ['It explains why lightning tends to take the shortest path to the ground.',
   'It offers a specific example that contradicts the saying in the first sentence.',
   'It supports the saying by showing that lightning prefers tall buildings.',
   'It introduces a new claim that the rest of the text goes on to explain.'], 'B',
  'The first sentence presents a saying, the second states that tall structures are struck repeatedly, and the last sentence gives a specific example: the Empire State Building is hit many times a year. That example contradicts the saying, as choice B states. Choice A describes the second sentence, not the last. Choice C reverses the relationship. Choice D is impossible, since the last sentence ends the text.',
  {'A': 'The explanation about the shortest path appears in the second sentence, not the last.', 'C': 'Repeated strikes on one building contradict the saying rather than supporting it.', 'D': 'The last sentence ends the text, so nothing follows it to explain a new claim.'}, difficulty='medium')
S('RW-TSP-015', 'Producing new aluminum requires mining bauxite ore and then using large amounts of electricity to separate the metal from oxygen. Recycling skips both steps: melting down used cans takes about 95 percent less energy than making the same amount of new metal. For this reason, aluminum is among the most valuable materials to recycle, and a recycled can may be back on a store shelf in as little as sixty days.', QS,
  ['It tells the story of a single can as it moves through a recycling plant.',
   'It describes two processes, compares their energy use, and draws a conclusion from that comparison.',
   'It describes each step of recycling aluminum and explains why each one is needed.',
   'It presents two opposing views about whether aluminum is worth recycling.'], 'B',
  'The text describes how new aluminum is produced, contrasts it with recycling, compares the energy each requires, and then concludes ("For this reason") that aluminum is valuable to recycle. Choice B describes this structure. Choice A invents a story about one can. Choice C overstates the description of recycling, which is a single sentence. Choice D invents a debate that the text does not contain.',
  {'A': 'The text does not follow a single can; it compares two processes.', 'C': 'The text does not walk through the steps of recycling.', 'D': 'The text presents one view, supported by an energy comparison; it does not present opposing opinions.'})
