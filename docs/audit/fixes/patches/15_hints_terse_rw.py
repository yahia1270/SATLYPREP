# Batch 15: terse distractor hints ("No contrast.", "Singular.", "It rose.") rewritten to name the specific error.
P = {}
W = 'Terse hint ("No contrast.", "Singular.", etc.) rewritten to explain why this choice is wrong.'
H = {
 'RW-CTC-051': {'A': 'Text 2 quotes more of Wordsworth’s essay; it does not present any poem as an example.'},
 'RW-CTC-074': {'B': 'Theoharis discusses how the boycott was organized, so she clearly treats it as an event that took place.',
                'C': 'Theoharis emphasizes the role of local organizers, which is the opposite of saying King acted alone.',
                'D': 'Text 2 credits local activists with launching the boycott; it never says they opposed it.'},
 'RW-CTC-076': {'D': 'Text 2 says productivity has risen roughly as Keynes expected, not that it has fallen.'},
 'RW-CTC-078': {'B': 'The researchers credit other sources of fluoride with reducing decay; they never say fluoride causes decay.',
                'D': 'Both texts describe tooth decay declining, not increasing.'},
 'RW-TSP-045': {'C': 'The text explains why chili peppers feel hot; it gives no advice about whether people should eat them.'},
 'RW-RSY-075': {'B': 'This mentions Pando’s possible age, but the goal is to explain why Pando is considered a single organism.',
                'D': 'This gives Pando’s size and location but not the shared root system and genetics that make it one organism.'},
 'RW-RSY-076': {'B': 'This gives only background about Sequoyah; it omits what made his achievement remarkable.'},
 'RW-RSY-081': {'B': 'This gives biographical details and mentions the calendar, not his record-setting calculation of pi.',
                'D': 'This focuses on the calendar; the goal concerns how long his calculation of pi remained the most precise.'},
 'RW-CID-056': {'A': 'The text says the predicted traffic problems did not happen; traffic adapted after the highway was removed.'},
 'RW-CID-067': {'A': 'The text describes songs that change gradually in the North Pacific and spread rapidly in the South Pacific.'},
 'RW-CID-072': {'D': 'The text says grids suited cities that were growing rapidly, not slowly.'},
 'RW-CID-082': {'D': 'Organizers expected a day or two, but the boycott actually lasted 381 days.'},
 'RW-CID-083': {'B': 'The ravens learned to use a tool to open the box, so they did not refuse to use tools.'},
 'RW-CID-093': {'A': 'The text says French and English inches differed, which helped create the myth about his height.',
                'C': 'The text says his height of about 1.69 meters was roughly average for a Frenchman of his time.'},
 'RW-COE-090': {'A': 'How many speeches the politician gave says nothing about whether this speech was rewritten by the editor.'},
 'RW-INF-022': {'C': 'Fish need water; the text explains that liquid water remains beneath the insulating ice.'},
 'RW-INF-027': {'D': 'Fruit sales rose by 25 percent after the move, which suggests customers bought more fruit, not that they dislike it.'},
 'RW-INF-055': {'B': 'The text says forest birds sang lower, slower songs than scrubland birds, so the songs are not identical.'},
 'RW-INF-059': {'B': 'The text says the males are much smaller than the females, not larger.'},
 'RW-INF-079': {'A': 'The text reports that daylighting reduced flooding, the opposite of this claim.'},
 'RW-BND-114': {'A': 'The introductory phrase "In her 1963 book The Feminine Mystique" must be followed by a comma before the main clause.'},
 'RW-BND-146': {'C': '"Mauna Kea in Hawaii" is a nonessential element set off by commas; the comma before it is needed to match the one after "Hawaii."'},
 'RW-BND-147': {'B': 'When "however" follows a semicolon and begins the second clause, it must be followed by a comma.'},
 'RW-FSS-021': {'B': 'The pronoun refers to "coral polyps," which is plural, so the singular "its" does not agree.'},
 'RW-FSS-041': {'C': 'The subject is the singular "the Great Enclosure," and the plural past-tense "were" agrees with neither its number nor the present tense of the text.'},
 'RW-FSS-045': {'D': 'The subject is the singular "a hymnal"; "were" is plural, and the text describes the collection in the present tense.'},
 'RW-FSS-057': {'C': 'The pronoun refers to the plural "libraries," so the singular "it" does not agree.'},
 'RW-FSS-065': {'C': '"Each" is singular, so the pronoun must be singular; "their" is plural.'},
 'RW-FSS-072': {'A': 'The subject is "each," which is singular; "were" is plural and also shifts to the past tense.'},
 'RW-FSS-088': {'A': 'With "neither ... nor," the verb agrees with the nearer subject, "the wildfires," which is plural; "has been able" is singular.'},
 'RW-FSS-108': {'D': 'The pronoun refers to "leatherback sea turtles," which is plural, so the singular "its" does not agree.'},
 'RW-FSS-111': {'A': 'The railroad was completed in 1869, a past event, so the future tense "will drive" does not fit.',
                'B': 'The railroad was completed in 1869, a past event, so the present tense "drive" does not fit.'},
 'RW-FSS-127': {'B': '"By the end of the twentieth century" describes a completed past period, so the future tense does not fit.',
                'C': '"By the end of the twentieth century" describes an action completed before a past time, which requires the past perfect, not the present tense.'},
 'RW-FSS-156': {'C': 'The subject is "every one," which is singular; "were" is plural and also shifts to the past tense.'},
 'RW-FSS-176': {'B': '"Both the teacher and her students" is a compound subject, which is plural; "was" is singular.'},
 'M-LEITV-005': {'B': 'Substitute $x = 4$: $5(4) - 4 = 20 - 4 = 16$. Check the subtraction.'},
 'M2026PM-M2-020': {'A': '$7$ is the value of $x + y$; add the equations instead to get $4x + y$.',
                    'B': '$13$ is the value of $4x - y$; check the sign of the $y$-term.'},
 'M2026PM-M2E-011': {'B': 'Divide the coefficients as well as the $x$-terms: $8 \\div 4 = 2$.'},
 'M2026PM-M2E-017': {'A': 'Distribute the 4 to both terms: $4 \\times 2x = 8x$, not $6x$.'},
 'M2026PM-M1-022': {'D': '$64$ is $p^2$. Set the discriminant $p^2 - 64$ equal to $0$, then take the positive square root.'},
 'M2026PM-M2E-001': {'A': '$3^2 = 9$, not $25$. Find the positive number whose square is $25$.'},
 'M2026PM-M1-020': {'A': 'This is $\\cos A$, adjacent over hypotenuse. Tangent is opposite over adjacent.',
                    'C': 'This is $\\sin A$, opposite over hypotenuse. Tangent is opposite over adjacent.'},
 'M2026PM-M2E-005': {'B': 'This is the diameter. The radius is half the diameter.'},
}
TRN = {
 'RW-TRN-060': ('the second sentence gives a specific detail of how the design let crowds move quickly', {'A': 'by contrast', 'C': 'nevertheless'}),
 'RW-TRN-062': ('rarely revising typed manuscripts is a result of having already revised in the notebooks', {'A': 'on the other hand', 'C': 'for instance', 'D': 'nevertheless'}),
 'RW-TRN-070': ('the Islamic scholars’ advances happened at the same time as the period described in the first sentence', {'A': 'therefore', 'D': 'similarly'}),
 'RW-TRN-071': ('the shorter voyage restates the practical effect of no longer sailing around South America', {'A': 'for instance', 'B': 'nevertheless', 'D': 'by contrast'}),
 'RW-TRN-072': ('researchers’ watching for changes follows logically from the elk’s effect on the trees', {'A': 'in contrast', 'C': 'similarly', 'D': 'nonetheless'}),
 'RW-TRN-086': ('gasoline is contrasted with kerosene, the valuable product', {'B': 'therefore', 'C': 'likewise'}),
 'RW-TRN-093': ('the second sentence describes a recent change that contrasts with the river’s natural sediment flow', {'A': 'similarly', 'B': 'therefore', 'C': 'for instance'}),
 'RW-TRN-100': ('the second clause says what the maps were for instead of navigation', {'B': 'similarly', 'C': 'for example', 'D': 'as a result'}),
 'RW-TRN-102': ('the 2015 withdrawal confirms that the vault served its purpose', {'A': 'nevertheless', 'B': 'otherwise', 'D': 'in contrast'}),
 'RW-TRN-107': ('the ash that destroyed the city is the same thing that preserved it, an ironic twist', {'B': 'for instance', 'C': 'similarly', 'D': 'in other words'}),
 'M2026PRW-M2-022': ('the finding is valuable despite the limitation just described', {'A': 'for instance'}),
}
MEAN = {'by contrast': 'a contrast', 'in contrast': 'a contrast', 'on the other hand': 'a contrast', 'nevertheless': 'that something happens despite the previous point',
        'nonetheless': 'that something happens despite the previous point', 'therefore': 'a consequence', 'as a result': 'a result',
        'similarly': 'a similar point', 'likewise': 'a similar point', 'for instance': 'an example', 'for example': 'an example',
        'otherwise': 'what would happen under other conditions', 'in other words': 'a restatement'}
for code, d in H.items():
    k = CUR[code]['correctChoice']
    assert k not in d, code
    P[code] = {**{'hint' + L: v for L, v in d.items()}, '_why': W}
for code, (fit, d) in TRN.items():
    k = CUR[code]['correctChoice']; assert k not in d, code
    hints = {}
    for L, w in d.items():
        assert CUR[code]['choice' + L].strip().rstrip(',').lower() == w, (code, L)
        hints['hint' + L] = f'"{CUR[code]["choice" + L].strip().rstrip(",")}" signals {MEAN[w]}, but {fit}.'
    P[code] = {**hints, '_why': W}
