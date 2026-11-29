# Batch 12-12: Rhetorical Synthesis (answer-length cue, thin explanations) and Transitions (thin explanations).
P = {}
def KC(c): return CUR[c]['choice' + CUR[c]['correctChoice']]
def R(code, goal, keywhy, hints, choices=None):
    k = CUR[code]['correctChoice']
    body = f'The goal is to {goal}. Choice {k} does this: {keywhy} ' + ' '.join(f'Choice {L} {h[0].lower() + h[1:]}' for L, h in sorted(hints.items()))
    hints = {L: 'This choice ' + h[0].lower() + h[1:] for L, h in hints.items()}
    rwext(CUR, P, code, '', '', body, hints, choices=choices)
def T(code, relation, hints):
    k = CUR[code]['correctChoice']
    body = f'{relation} "{KC(code).strip(",")}" (choice {k}) signals that relationship. ' + ' '.join(hints[L] for L in sorted(hints))
    rwext(CUR, P, code, '', '', body, hints)

R('RW-RSY-069', 'emphasize the mission’s historic achievement', 'it states that Philae became the first spacecraft ever to land on a comet.',
  {'B': 'Gives only the launch date and agency.', 'C': 'Describes reaching the comet, which was not the historic first.', 'D': 'Gives only the start and end dates.'},
  choices=[KC('RW-RSY-069'), 'The European Space Agency launched the Rosetta mission in 2004 to study a distant comet.',
           'In 2014, after a ten-year journey, the Rosetta spacecraft reached Comet 67P/Churyumov-Gerasimenko.', 'The Rosetta mission, which the European Space Agency launched in 2004, ended in 2016.'])
R('RW-RSY-070', 'emphasize a way in which the Amazon clearly surpasses the Nile', 'it identifies water volume, where the Amazon’s lead is clear, rather than length, which is disputed.',
  {'A': 'Compares length, where the Nile is listed as longer.', 'B': 'States a similarity between the rivers.', 'C': 'Relies on length, which is disputed, so it does not show a clear advantage.'})
R('RW-RSY-071', 'emphasize Ginsburg’s success as a lawyer before she became a justice', 'it gives her record as a lawyer, winning five of the six cases she argued.',
  {'B': 'Concerns her time as a justice.', 'C': 'Mentions a role she held but not her success in arguing cases.', 'D': 'Concerns her time as a justice, not as a lawyer.'})
R('RW-RSY-072', 'explain the conditions under which a sea star can regrow an entire body', 'it states the condition: part of the central disc must be attached to the arm.',
  {'A': 'Gives timing for regrowing arms, not the condition for regrowing a body.', 'C': 'Gives timing, not the condition.', 'D': 'Mentions regeneration of arms without giving the condition for regrowing a body.'},
  choices=['Sea stars can regenerate arms they have lost, a process that usually takes several months.', KC('RW-RSY-072'),
           'Regenerating a lost arm can take a sea star several months or even an entire year.', 'Sea stars, which have neither a brain nor blood, are able to regenerate arms they have lost.'])
R('RW-RSY-073', 'explain how Roman aqueducts moved water', 'it explains the mechanism: gravity, with the channels sloping gradually downhill.',
  {'A': 'States their purpose and survival, not how they moved water.', 'C': 'Gives the volume of water, not the mechanism.', 'D': 'Concerns which aqueducts survive, not how they worked.'})
R('RW-RSY-074', 'emphasize Latimer’s contributions to two major inventions', 'it names both: the telephone patent drawings and the improved carbon filament for light bulbs.',
  {'A': 'Mentions only one invention.', 'B': 'Gives biographical background, not his contributions to inventions.', 'D': 'Gives biographical background, not his contributions to inventions.'},
  choices=['In 1881, Lewis Latimer patented an improved method of making the carbon filaments used in light bulbs.',
           'Lewis Latimer, the son of parents who had escaped slavery, taught himself the skill of mechanical drawing.', KC('RW-RSY-074'),
           'Lewis Latimer was a self-taught draftsman whose parents had escaped from slavery before he was born.'])
R('RW-RSY-077', 'describe two ways pufferfish defend themselves', 'it names both defenses: inflating their bodies and carrying a deadly poison.',
  {'B': 'Describes only one defense, inflating.', 'C': 'Describes only one defense, the poison.', 'D': 'Describes only one defense, the poison.'},
  choices=[KC('RW-RSY-077'), 'Pufferfish can quickly inflate their bodies to two or three times their normal size by swallowing water.',
           'Predators that eat a pufferfish may die from tetrodotoxin, the poison that many pufferfish carry.', 'Many pufferfish species carry tetrodotoxin, a poison that is more toxic than cyanide.'])
R('RW-RSY-078', 'emphasize an important scientific discovery Hubble contributed to', 'it names the discovery (the accelerating expansion of the universe) and notes the Nobel Prize it earned.',
  {'B': 'Gives the launch date and orbit, not a discovery.', 'C': 'Gives only the launch date.', 'D': 'Gives only the orbit.'},
  choices=[KC('RW-RSY-078'), 'The Hubble Space Telescope, launched in 1990, orbits Earth at an altitude of about 540 kilometers.',
           'The Hubble Space Telescope has been orbiting Earth and sending images back to astronomers since 1990.', 'Hubble orbits Earth about 540 kilometers above the surface, high above the blurring effects of the atmosphere.'])
R('RW-RSY-079', 'describe how views of code-switching have changed', 'it gives both the old view (a sign of poor skills) and the new view (rule-governed and skillful).',
  {'A': 'Gives only the old view.', 'B': 'Defines code-switching without describing any change in views.', 'C': 'Gives only the new view.'},
  choices=['Linguists once believed that switching between languages within a conversation was a sign of poor language skills.',
           'Bilingual people often switch between languages within a single conversation, a practice called code-switching.',
           'According to recent research, code-switching follows grammatical rules and reflects skill in both languages.', KC('RW-RSY-079')])
R('RW-RSY-080', 'emphasize the area’s recovery after the eruption', 'it describes plants and animals returning to the blast zone and scientists studying that recovery.',
  {'A': 'Describes the destruction, not the recovery.', 'C': 'Describes the destruction, not the recovery.', 'D': 'Gives only the date of the eruption.'},
  choices=['The 1980 eruption of Mount St. Helens removed about 400 meters from the top of the mountain.', KC('RW-RSY-080'),
           'The eruption of Mount St. Helens in May 1980 created a vast blast zone across the surrounding forest.', 'Mount St. Helens, a volcano in Washington State, erupted on May 18, 1980.'])
R('RW-RSY-082', 'emphasize how dramatically the cost of sequencing a genome has fallen', 'it contrasts the original cost (about 2.7 billion dollars) with today’s cost (a few hundred dollars).',
  {'A': 'Gives today’s speed without a cost comparison.', 'B': 'Describes an effect of cheaper sequencing, not how much the cost fell.', 'D': 'Describes the project’s goal, with no cost comparison.'},
  choices=['Today, a complete human genome can be sequenced in a single day in many laboratories.',
           'Cheaper genome sequencing has made genetic testing widely available to doctors and patients.', KC('RW-RSY-082'),
           'The Human Genome Project, which began in 1990, set out to map every gene in human DNA.'])
R('RW-RSY-083', 'correct the misconception that Hopper’s team invented the term "bug"', '"Although" acknowledges the famous moth incident while stating that the word was already in use before 1947.',
  {'A': 'Describes the logbook note without correcting the misconception.', 'B': 'Describes the event without correcting the misconception.', 'C': 'Gives biographical information only.'})
R('RW-RSY-084', 'explain why Skara Brae is so well preserved', 'it gives the reason: the village was buried by sand for thousands of years.',
  {'A': 'Explains how the village was discovered, not why it is well preserved.', 'B': 'Gives the location and age, not the reason for its preservation.', 'D': 'Describes features of the houses, not why they survived.'},
  choices=['A violent storm in 1850 stripped away the sand and uncovered the ancient village of Skara Brae.',
           'Skara Brae is a 5,000-year-old stone village in the Orkney Islands, off the north coast of Scotland.', KC('RW-RSY-084'),
           'Skara Brae’s stone houses contain built-in stone furniture, including beds and dressers.'])

T('RW-TRN-026', 'The first sentence states generally that the waggle dance shows where food is, and the second gives a precise detail about how it does so (the angle indicates direction).',
  {'A': '"Otherwise" introduces what would happen under different conditions, which does not fit.', 'B': '"However" signals a contrast, but the second sentence explains the first rather than contradicting it.', 'D': '"Instead" signals a replacement, but the detail adds to the first sentence.'})
T('RW-TRN-055', 'Early critics dismissed photography as art, and Stieglitz argued the opposite.',
  {'B': '"Therefore" would mean Stieglitz’s argument followed from the critics’ dismissal, but he opposed them.', 'C': '"Similarly" signals agreement, but Stieglitz disagreed with the critics.', 'D': '"For example" would make Stieglitz one of the critics, but he argued against them.'})
T('RW-TRN-056', 'Shrinking glaciers mean less meltwater, so communities that depend on it may face shortages; the last sentence states a consequence of the first two.',
  {'A': '"Nevertheless" signals that something happens despite what came before, but the shortages follow from it.', 'C': '"For instance" introduces an example, but the shortages are a result of shrinking glaciers.', 'D': '"Likewise" introduces a similar point, but the shortages are a consequence.'})
T('RW-TRN-058', 'After the colon, the text gives precise figures that show how the Mexican data support the view.',
  {'B': '"Meanwhile" introduces a separate, simultaneous event, but the figures are the evidence itself.', 'C': '"In contrast" signals opposition, but the figures support the economists’ view.', 'D': '"Nevertheless" signals a contrast, but the figures agree with the view.'})
T('RW-TRN-059', 'The first sentence describes one ability (changing color) and the second adds another (changing texture).',
  {'A': '"Consequently" signals a result, but changing texture is not caused by changing color.', 'B': '"Instead" signals a replacement, but octopuses can do both.', 'D': '"Nonetheless" signals a contrast, but the second ability adds to the first.'})
T('RW-TRN-061', 'Scientists assumed the deep ocean floor was nearly lifeless, but the 1977 discovery of thriving communities contradicted that assumption.',
  {'A': '"In addition" adds a supporting point, but the discovery contradicts the assumption.', 'B': '"For example" introduces an illustration, but the discovery is not an example of lifelessness.', 'C': '"Similarly" signals likeness, but the discovery goes against the assumption.'})
T('RW-TRN-063', 'Most birds build nests, while the emperor penguin builds none; the second sentence describes an exception to the first.',
  {'B': '"As a result" signals a consequence, but the penguin’s behavior does not follow from other birds’ behavior.', 'C': '"Likewise" signals similarity, but the penguin differs from most birds.', 'D': '"For example" would make the penguin an example of nest building, but it is an exception.'})
