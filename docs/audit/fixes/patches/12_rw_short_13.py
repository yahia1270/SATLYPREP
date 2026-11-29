# Batch 12-13: Transitions items with thin explanations and terse hints ("Not similar.").
P = {}
MEAN = {'similarly': 'a parallel or similar idea', 'likewise': 'a parallel or similar idea', 'for example': 'an example of the previous point',
        'for instance': 'an example of the previous point', 'in other words': 'a restatement of the previous point', 'therefore': 'a consequence of the previous point',
        'thus': 'a consequence of the previous point', 'as a result': 'a consequence of the previous point', 'consequently': 'a consequence of the previous point',
        'accordingly': 'a consequence of the previous point', 'for this reason': 'a consequence of the previous point', 'however': 'a contrast with the previous point',
        'in contrast': 'a contrast with the previous point', 'by contrast': 'a contrast with the previous point', 'conversely': 'an opposite case',
        'nevertheless': 'that something happens despite the previous point', 'nonetheless': 'that something happens despite the previous point',
        'even so': 'that something happens despite the previous point', 'instead': 'a replacement for or alternative to the previous point',
        'otherwise': 'what would happen under different conditions', 'moreover': 'an additional point in the same direction', 'in addition': 'an additional point in the same direction',
        'furthermore': 'an additional point in the same direction', 'meanwhile': 'a separate event happening at the same time', 'specifically': 'a precise detail of the previous point',
        'later': 'a later event in a sequence', 'yet': 'a contrast with the previous point', 'indeed': 'emphasis that confirms the previous point', 'in fact': 'emphasis that confirms or corrects the previous point',
        'subsequently': 'a later event in a sequence', 'still': 'a qualification despite the previous point', 'eventually': 'a later outcome', 'finally': 'the last in a series of events',
        'over time': 'a gradual later change', 'of these': 'a selection from the group just mentioned', 'in this way': 'the result of the process just described',
        'in reality': 'a correction of the previous belief', 'only six years later': 'a striking development a short time later', 'she also': 'an additional point about the same subject',
        'by comparison': 'a comparison with the previous point'}
def word(c, L): return CUR[c]['choice' + L].strip().rstrip(',').strip()
def T(code, relation, fit):
    """relation: what the two parts of the text do; fit: short phrase saying what relationship actually holds."""
    k = CUR[code]['correctChoice']; kw = word(code, k)
    hints = {}
    for L in 'ABCD':
        if L == k: continue
        w = word(code, L); m = MEAN.get(w.lower(), 'a different relationship')
        hints[L] = f'"{w}" signals {m}, but {fit}.'
    body = f'{relation} "{kw}" (choice {k}) signals that relationship. The other choices signal relationships that the text does not have.'
    rwext(CUR, P, code, '', '', body, hints)

T('RW-TRN-064', 'The first sentence describes a very short first flight, and the second describes a far longer flight achieved soon afterward. The blank must stress how quickly flight advanced.', 'the second sentence describes a dramatic advance made a short time later')
T('RW-TRN-065', 'Because sharks have cartilage instead of bone, their skeletons rarely fossilize; the second sentence states a consequence of the first.', 'the fact that fossils are mostly teeth follows from sharks lacking bones')
T('RW-TRN-066', 'The text contrasts the original cut-and-cover line with later lines bored deep underground.', 'the later lines were built in a very different way')
T('RW-TRN-067', 'Researchers expected more choices to increase buying, but the jam study found the opposite.', 'the study’s result contradicted the researchers’ expectation')
T('RW-TRN-068', 'The text describes Curie’s first Nobel Prize in 1903 and then a second one in 1911, a later event in her career.', 'the second prize came later and added to the first')
T('RW-TRN-069', 'Rainforests cover a small share of land, yet they hold more than half of all species; the second sentence contrasts with what the first might lead one to expect.', 'the rainforests’ huge share of species is surprising given their small area')
T('RW-TRN-073', 'The first sentence names what O’Keeffe is best known for, and the second adds another major subject she painted.', 'the desert paintings are an additional body of work, not a replacement or result')
T('RW-TRN-074', 'Most sunlight is absorbed by land and oceans, while fresh snow reflects most of it; the second sentence contrasts with the first.', 'snow behaves very differently from land and oceans')
T('RW-TRN-075', 'The text moves from manual switchboards to the automatic systems that later replaced them, a development over time.', 'automatic switching came later and replaced manual connections')
T('RW-TRN-076', 'Archaeologists believed Troy was legendary, but excavations revealed the remains of a real city; the second sentence contradicts the first.', 'the excavations contradicted the earlier belief')
T('RW-TRN-077', 'Losing body water concentrates the midge’s fluids so that they do not freeze; the second sentence explains how the process in the first sentence helps it survive.', 'the second sentence describes the result of the process just described')
T('RW-TRN-078', 'Most people imagine the Sahara as sand dunes, and the second sentence corrects that belief with what is actually true.', 'the second sentence corrects a common belief')
T('RW-TRN-079', 'The first sentence makes a general claim about inventions, and the second gives Velcro as a specific example.', 'Velcro is an example of the general claim')
T('RW-TRN-080', 'The library is often said to have been destroyed in one fire, but most historians believe it declined gradually; the second sentence contradicts the first.', 'historians’ view contradicts the popular account')
T('RW-TRN-081', 'The first sentence says the crows can solve multistep puzzles, and the second describes an experiment that illustrates this ability.', 'the experiment is an example of the crows’ ability')
T('RW-TRN-082', 'After twelve rejections, a publisher at last accepted the novel; the second sentence describes the end of a series of events.', 'the acceptance came at the end of the series of rejections')
T('RW-TRN-083', 'Rubber trees are native to the Amazon, yet most natural rubber now comes from Southeast Asia; the second sentence is true despite the first.', 'production moved far from where the trees are native')
T('RW-TRN-084', 'The second sentence strengthens the claim in the first by adding an even more striking fact about the reef’s size.', 'the second sentence emphasizes and confirms the first')
T('RW-TRN-085', 'Computers were expected to struggle against top players, yet Deep Blue defeated the world champion; the victory came despite that expectation.', 'the victory went against what was expected')
T('RW-TRN-087', 'Lightning heats air so quickly that it creates a shock wave, and the final sentence names the effect of that shock wave: thunder.', 'thunder is the result of the shock wave just described')
T('RW-TRN-088', 'The Silk Road is often imagined as a single highway, and the second sentence corrects that image with what it actually was.', 'the second sentence corrects the common image')
T('RW-TRN-089', 'The drought killed most small-beaked finches, and the next generation, which came afterward, had larger beaks.', 'the larger beaks came in the following generation, after the drought')
T('RW-TRN-090', 'Doctors believed diseases spread through "bad air," but Pasteur’s experiments established a different cause; the second sentence contradicts the first.', 'Pasteur’s findings contradicted the earlier belief')
T('RW-TRN-091', 'Most deserts are hot, but the largest desert, Antarctica, is frozen; the second sentence contrasts with the first.', 'Antarctica is an exception to the generalization')
T('RW-TRN-092', 'Monk was criticized early in his career, and his innovations were recognized gradually afterward; the blank introduces a change that happened over time.', 'his reputation changed gradually over the years')
T('RW-TRN-094', 'Plants cannot flee from insects, so they defend themselves another way, with chemicals; the second sentence describes an alternative to escaping.', 'chemical defenses take the place of the escape that plants cannot make')
T('RW-TRN-095', 'The text compares the speed of sound in air with its much faster speed in water.', 'the second sentence compares a different speed with the first')
T('RW-TRN-096', 'The first sentence mentions the pyramids of Giza as a group, and the second singles out one of them, the Great Pyramid.', 'the Great Pyramid is singled out from the group just mentioned')
T('RW-TRN-097', 'Electric vehicles produce no tailpipe emissions, but their overall impact still depends on how their electricity is generated; the second sentence qualifies the first.', 'the second sentence adds a qualification to the first')
T('RW-TRN-098', 'The first sentence says Kusama is famous for polka dots, and the second gives a specific example of her work with dots.', 'the Infinity Mirror Rooms are an example of her use of dots')
T('RW-TRN-099', 'Salmon hatch in streams and live in the ocean, and at the end of that period they return to their home streams; the blank introduces a later outcome.', 'the return to their home streams comes at a later stage of their lives')
T('RW-TRN-101', 'Most snail shells coil to the right, but a small number coil to the left; the second sentence describes an exception.', 'left-coiling snails are an exception to the first sentence')
T('RW-TRN-103', 'The first sentences say Austen published anonymously, and the last adds an even stronger statement of that point: her name did not appear until after her death.', 'the last sentence emphasizes and strengthens the point already made')
T('RW-TRN-104', 'Scientists once believed only humans could recognize themselves, but experiments showed other animals can too; the second sentence contradicts the first.', 'the experiments contradicted the earlier belief')
T('RW-TRN-105', 'Early steam engines were inefficient, and Watt’s improvements came decades afterward; the blank introduces a later development.', 'Watt’s improvements came later and solved the earlier problem')
T('RW-TRN-106', 'The cheetah is extremely fast, but it can keep up that speed for only a short time; the second sentence limits the first.', 'the second sentence states a limitation that contrasts with the first')
T('RW-TRN-108', 'Many people assume tomatoes were always part of Italian cooking, and the second sentence corrects that assumption with the actual history.', 'the second sentence corrects a common assumption')
T('RW-TRN-109', 'Leafcutter ants do not eat the leaves they carry; they use them to grow fungus, which they eat in place of the leaves.', 'growing fungus is what the ants do in place of eating the leaves')
T('RW-TRN-110', 'Galileo first saw the points of light and only after observing them over several nights concluded they were moons; the blank introduces the later conclusion.', 'his conclusion came after a period of observation')
T('RW-TRN-111', 'The first sentence gives one surprising fact about polar bears (black skin), and the second adds another (their fur is not actually white).', 'the second sentence adds another surprising fact in the same direction')
