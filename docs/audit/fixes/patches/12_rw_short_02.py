# Batch 12-02: short-passage / thin-explanation Boundaries items (context added, rule-based explanations).
P = {}
def X(code, pre, post, body, hints, **kw): rwext(CUR, P, code, pre, post, body, hints, **kw)
RUNON = 'Without punctuation, the two independent clauses run together, creating a run-on sentence.'
SPLICE = 'A comma alone cannot join two independent clauses; that creates a comma splice.'
SUBJ = lambda mark: f'A {mark} cannot separate the subject from its verb.'
def appos(subject, verb):
    return (f'The phrase between {subject} and the verb "{verb}" adds information and is set off by an opening comma, so it must be closed by a matching comma before "{verb}". '
            'A semicolon or a colon cannot separate a subject from its verb, and leaving out the closing comma leaves the phrase unclosed.')
def series(items):
    return f'The sentence lists items in a simple series ({items}). Commas separate items in such a series. A colon introduces a list but cannot separate its items, a semicolon separates items only when they already contain commas, and leaving out the comma runs two items together.'
def colon(what):
    return f'The words before the blank form a complete independent clause that announces {what}, and the words after it supply it. A colon is the mark that introduces such an explanation or list. A semicolon needs an independent clause on both sides, a comma cannot introduce this kind of list or explanation after a complete clause, and no punctuation runs the two parts together.'

X('RW-BND-033', 'To shade a stretch of stream that had grown too warm for trout, a watershed council organized a weekend planting.', '',
  series('"oak, maple, and pine"') + ' So choice D is correct.',
  {'A': 'Semicolons separate list items only when the items already contain commas.', 'B': 'A colon can introduce a list but cannot separate items within it.', 'C': 'A comma is needed between "maple" and the next item.'})
X('RW-BND-034', 'The neighborhood bakery has operated in the same storefront since 1952.', 'Customers line up before dawn on weekends to buy them still warm.',
  colon('"one item in particular"') + ' So choice C is correct; choice A adds "and," which turns the item into a separate idea.',
  {'A': 'Adding "and" makes "its cinnamon rolls" a separate idea instead of naming the "one item."', 'B': 'A semicolon needs an independent clause after it, but "its cinnamon rolls" is just a noun phrase.', 'D': 'Without punctuation, the phrase naming the item runs into the clause that announces it.'})
X('RW-BND-035', '', 'It accelerates so quickly, however, that it overheats after only a short sprint.',
  appos('"The cheetah"', 'can reach') + ' So choice C is correct.',
  {'A': SUBJ('colon'), 'B': 'The phrase opens with a comma after "cheetah," so it needs a matching closing comma.', 'D': SUBJ('semicolon')})
X('RW-BND-036', 'Engineers discovered corrosion in several of the steel cables that support the old river crossing.', '',
  'Two independent clauses meet at the blank: "The bridge was closed for repairs" and "drivers had to take a long detour." A comma followed by the conjunction "and" joins them correctly, as in choice B. Choice A puts the comma after "and," choice C uses only a comma, and choice D uses no punctuation.',
  {'A': 'The comma belongs before "and," not after it.', 'C': SPLICE, 'D': RUNON})
X('RW-BND-037', 'For her solo trek along the ridge, the biologist had to carry everything on her back for nine days.', '',
  colon('that she packed "only the essentials"') + ' So choice C is correct.',
  {'A': 'A semicolon needs an independent clause after it, but what follows is a list.', 'B': 'Without punctuation, the list runs into the clause that introduces it.', 'D': 'A comma cannot introduce a list that follows a complete independent clause.'})
X('RW-BND-038', 'A storm swept through the town on the afternoon of the final exam.', '',
  'The sentence begins with a dependent clause, "When the power went out," followed by an independent clause. An introductory dependent clause is followed by a comma, as in choice D. A semicolon or a colon (choices A and C) must follow an independent clause, and choice B leaves out the needed comma.',
  {'A': 'A semicolon cannot follow a dependent clause such as "When the power went out."', 'B': 'An introductory dependent clause needs a comma before the main clause.', 'C': 'A colon must follow an independent clause, not a dependent one.'})
X('RW-BND-039', 'Designed by Frank Lloyd Wright, the Guggenheim Museum in New York is known for its spiral ramp.', '',
  'Two independent clauses meet at the blank: "The museum opened in 1959" and "it has welcomed millions of visitors since then." A semicolon can join closely related independent clauses, as in choice A. Choice B uses no punctuation, choice C uses only a comma, and choice D adds a comma after "and."',
  {'B': RUNON, 'C': SPLICE, 'D': 'A comma does not follow the conjunction "and"; the comma, if used, goes before it.'})
X('RW-BND-040', '', 'Scientists monitor it closely, since an eruption today could spread ash over the Tokyo region.',
  appos('"Mount Fuji"', 'last erupted') + ' So choice C is correct.',
  {'A': SUBJ('semicolon'), 'B': 'The phrase opens with a comma after "Fuji," so it needs a matching closing comma.', 'D': SUBJ('colon')})
X('RW-BND-041', 'Neapolitan pizza dough follows strict traditional rules.', 'The dough must then rise for at least eight hours before it is baked.',
  colon('"only three ingredients"') + ' So choice D is correct.',
  {'A': 'Without punctuation, the list runs into the clause that introduces it.', 'B': 'A comma cannot introduce a list that follows a complete independent clause.', 'C': 'A semicolon needs an independent clause after it, but what follows is a list.'})
X('RW-BND-042', '', 'Like all mammals, they breathe air and nurse their young, even though they spend much of their lives in the water.',
  'The subject of the sentence is the series "Dolphins, whales, and seals," and the verb is "are." Within the series, commas separate the items and "and" comes before the last item; no punctuation separates the whole subject from its verb. Choice D follows these rules. Choice A puts a comma after "and," choice B separates the subject from its verb with a comma, and choice C adds a semicolon to a simple list.',
  {'A': 'A comma does not follow "and" in a list.', 'B': 'A comma after "seals" would separate the subject from its verb, "are."', 'C': 'A semicolon does not belong in a simple list.'})
X('RW-BND-043', '', 'Its usefulness as a radio antenna helped persuade the city to keep it standing.',
  appos('"The Eiffel Tower"', 'was') + ' So choice B is correct.',
  {'A': SUBJ('semicolon'), 'C': SUBJ('colon'), 'D': 'The phrase opens with a comma after "Tower," so it needs a matching closing comma.'})
X('RW-BND-044', 'The common phrase "blind as a bat" is misleading.', 'Some species even rely on sight more than on echolocation when traveling long distances.',
  'Two independent clauses meet at the blank: "Bats are not blind" and "in fact, they can see quite well." A semicolon joins them, and the introductory phrase "in fact" is followed by a comma, as in choice A. Choice B omits that comma, choice C uses no punctuation, and choice D uses only commas, creating a comma splice.',
  {'B': 'The phrase "in fact" at the start of the second clause is followed by a comma.', 'C': RUNON, 'D': 'Commas alone around "in fact" cannot join two independent clauses; that is a comma splice.'})
X('RW-BND-046', '', 'She still plants them every April from seeds she has saved for more than forty years.',
  appos('"My grandmother"', 'taught') + ' So choice D is correct.',
  {'A': SUBJ('semicolon'), 'B': SUBJ('colon'), 'C': 'The clause opens with a comma after "grandmother," so it needs a matching closing comma.'})
X('RW-BND-047', 'The ice storm brought down hundreds of branches and several utility poles across the county.', 'The lights did not come back on for three days.',
  'Two independent clauses meet at the blank: "The storm knocked out the power" and "we used candles for light." A comma followed by "so" joins them, as in choice A. Choice B uses only a comma, choice C places the comma after "so," and choice D uses no punctuation.',
  {'B': SPLICE, 'C': 'The comma belongs before "so," not after it.', 'D': RUNON})
X('RW-BND-048', 'The gallery displays some of the most valuable paintings in the country without glass covers.', 'Guards stand in every room to enforce it.',
  colon('"one rule for visitors"') + ' So choice A is correct; choice C adds "and," which makes the rule a separate instruction.',
  {'B': 'A comma cannot join the clause to the rule that follows; the rule is a complete statement.', 'C': 'Adding "and" makes the rule a separate idea instead of the content of "one rule."', 'D': 'Without punctuation, the rule runs into the clause that announces it.'})
X('RW-BND-050', '', 'Each city presented a plan for protecting its waterfront from rising seas.',
  'The colon introduces a list of three cities, and each item already contains a comma ("Lagos, Nigeria"). When list items contain commas, semicolons separate the items, as the text already does after "Peru." Choice B continues that pattern. A comma (choice A) would make the items hard to tell apart, a colon (choice C) cannot separate items within a list, and no punctuation (choice D) runs two items together.',
  {'A': 'Because the items contain commas, a comma here would blur where one city ends and the next begins.', 'C': 'A colon introduces a list; it cannot separate items within it.', 'D': 'Some punctuation is needed to separate the first item from the second.'})
X('RW-BND-059', '', 'Economics was added as a sixth category in 1968.',
  colon('"five fields"') + ' The list then separates its items with commas, so "fields: physics," (choice C) is correct. A semicolon (choice A) needs independent clauses on both sides, choice B leaves the list unintroduced, and choice D omits the comma after "physics" and fails to introduce the list.',
  {'A': 'A semicolon needs an independent clause after it, but what follows is a list.', 'B': 'Without punctuation, the list runs into "fields" without being introduced.', 'D': 'A comma cannot introduce the list here, and the comma needed after "physics" is missing.'})
X('RW-BND-073', 'Botanists define a berry as a fleshy fruit that develops from a single flower’s ovary and contains its seeds inside.', '',
  'The sentence contains an independent clause ("Bananas are botanically classified as berries") followed by a dependent clause beginning with "whereas." A comma before "whereas" correctly joins them, as in choice D. A period (choice B) would leave "Whereas strawberries … are not" as a fragment. A semicolon (choice C) cannot join an independent clause to a dependent one. Choice A places the comma after "whereas."',
  {'A': 'The comma belongs before "whereas," not after it.', 'B': 'A period would leave the "whereas" clause standing alone as a fragment.', 'C': 'A semicolon cannot join an independent clause to a dependent clause.'})
X('RW-BND-075', '', '',
  'Two independent clauses meet at the blank: "Some species of bamboo can grow almost a meter in a single day" and "this extraordinary speed makes bamboo one of the fastest-growing plants on Earth." A period correctly separates them into two sentences, as in choice D. Choice B uses only a comma, choice C uses no punctuation, and choice A adds a comma after "so."',
  {'A': 'No comma follows "so"; the comma, if used, goes before it.', 'B': SPLICE, 'C': RUNON})
X('RW-BND-077', 'The team spent two years preparing to cross Antarctica on skis, testing every piece of equipment in Arctic conditions.', '',
  colon('"one problem"') + ' So choice A is correct.',
  {'B': 'Without punctuation, the phrase naming the problem runs into the clause that announces it.', 'C': 'A comma cannot introduce the phrase that identifies the problem after a complete clause.', 'D': 'A semicolon needs an independent clause after it, but "the weather" is a noun phrase.'})
X('RW-BND-081', '', 'Researchers continue to propose theories linking it to everything from machine-gun belts to concrete mixers.',
  'The clause "whose origin remains uncertain" interrupts the subject, "The phrase," and its verb, "appears." It opens with a comma, so it must close with a comma, as in choice B. Choice A leaves it unclosed, a semicolon (choice C) cannot separate the subject from its verb, and a dash (choice D) does not match the opening comma.',
  {'A': 'The clause opens with a comma, so it needs a matching closing comma.', 'C': SUBJ('semicolon'), 'D': 'A clause opened with a comma must close with a comma, not a dash.'})
X('RW-BND-084', '', '',
  'Two independent clauses meet at the blank: "Architect Antoni Gaudí’s Sagrada Família … has been under construction since 1882" and "more than a century later, workers are still adding its final towers." A semicolon can join closely related independent clauses, as in choice C. Choice A places a comma after "and," choice B uses only a comma, and choice D uses no punctuation.',
  {'A': 'A comma does not follow the conjunction "and"; the comma, if used, goes before it.', 'B': SPLICE, 'D': RUNON})
X('RW-BND-090', '', 'Some have even survived being exposed to the vacuum of space for ten days.',
  appos('"Water bears"', 'can survive') + ' So choice B is correct.',
  {'A': SUBJ('semicolon'), 'C': 'The phrase opens with a comma after "Water bears," so it needs a matching closing comma.', 'D': SUBJ('colon')})
X('RW-BND-091', 'Discovered in 1799 by French soldiers in Egypt, the stone became the key to deciphering Egyptian hieroglyphs.', '',
  colon('"three scripts"') + ' So choice D is correct.',
  {'A': 'A semicolon needs an independent clause after it, but what follows is a list.', 'B': 'A comma cannot introduce a list that follows a complete independent clause.', 'C': 'Without punctuation, the list runs into the clause that introduces it.'})
X('RW-BND-096', '', 'Its deep blue color comes from small amounts of the element boron.',
  'The phrase "now housed at the Smithsonian’s National Museum of Natural History" interrupts the subject, "The Hope Diamond," and its verb, "weighs." It opens with a comma, so it must close with a comma, as in choice C. Choice A leaves it unclosed, a dash (choice B) does not match the opening comma, and a semicolon (choice D) cannot separate the subject from its verb.',
  {'A': 'The phrase opens with a comma, so it needs a matching closing comma.', 'B': 'A phrase opened with a comma must close with a comma, not a dash.', 'D': SUBJ('semicolon')})
X('RW-BND-100', 'In a 2016 experiment, researchers trained archerfish to spit water at one particular photograph of a person.', 'Even when shown dozens of other faces, the fish still picked out the familiar one.',
  'The clause "The scientists made a surprising discovery" announces a discovery, and the independent clause after the blank states what it was. A colon can introduce an independent clause that explains the one before it, as in choice B. A comma alone (choice A) creates a comma splice, choice C adds an unnecessary comma before "that," and choice D runs the clauses together.',
  {'A': SPLICE, 'C': 'No comma belongs before "that" when it introduces the content of the discovery.', 'D': RUNON})
