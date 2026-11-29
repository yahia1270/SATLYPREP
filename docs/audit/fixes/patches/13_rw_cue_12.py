# Batch 13-12: answer-length cue (Command of Evidence, Inferences, mock items). Distractors lengthened, same misreading.
P = {}
W = 'Answer-length cue: the key was much longer than every other choice. Distractors lengthened to match, each still embodying the same misreading.'
def C(code, **ch):
    assert CUR[code]['correctChoice'] not in ch, code
    P[code] = {**{'choice' + L: v for L, v in ch.items()}, '_why': W}

C('RW-COE-115', B='At the deep site, survival rates ranged only from 63% to 70%, regardless of coral source, while at the shallow site they ranged much more widely, from 38% to 74%.')
C('RW-COE-141', B='In July, Site Q had the most visits of the three websites, with 5.0 million, compared with 4.3 million for Site P.')
C('RW-COE-148', D='Seed feeders attracted 3 fewer bird species in spring than in winter, dropping from 14 species to 11, but still attracted the most.')
C('RW-COE-169', B='Elephants responded to recordings of lion roars by moving toward the sound together, with the adults in the group surrounding the young and facing the direction of the roars.')
C('RW-COE-172', D='The beetles drank more water on days with thicker fog than on days with thinner fog, according to measurements taken in the field.')
C('RW-COE-173', C='The editor wrote several articles praising improvements in the city’s public schools during the years she ran the newspaper.')
C('RW-COE-175', B='The bridge is wide enough to accommodate bicycles as well as pedestrians, and it is lit at night for safety.',
  C='Residents of both neighborhoods rated the bridge’s design as attractive in a survey taken after it opened.')
C('RW-COE-176', C='The map shows the coastlines of the region with roughly the same accuracy as other surviving maps from the same period.')
C('RW-COE-177', D='Office workers who exercised regularly ate less candy over the course of the study than those who did not.')
C('RW-COE-178', C='The predators’ footprints at the site cross the small dinosaur’s footprints in several places, showing that both passed through the area.')
C('RW-COE-179', D='The cost of running the bus system rose slightly after the change, since the city no longer collected fares.')
C('RW-COE-180', D='The number of coyotes living in cities has increased over the past several decades, according to wildlife surveys.')
C('RW-COE-181', D='Students who learned to read sheet music early practiced the same number of hours each week as other students did.')
C('RW-COE-182', B='Many stars in the same region of the sky vary in brightness, some of them on regular cycles lasting weeks.')
C('RW-COE-183', C='The flowering strips required little maintenance from farmers once they had been established.')
C('RW-COE-184', D='Students who took the online course spent an average of six hours on it over the course of the semester.')
C('RW-COE-185', A='The letters mention that she enjoyed taking long walks in the countryside around her home.')
C('RW-COE-186', A='Neighborhoods located near large parks have higher average home prices than neighborhoods located far from parks.')
C('RW-COE-187', D='Turbines with the new blades generated more electricity in strong winds than they did in weak winds during the tests.')
C('RW-COE-188', D='Families in the village tended to share food most often with the neighbors who lived closest to them, whether or not they were related.')
C('RW-COE-189', D='The plant is among the most popular houseplants sold, and many buyers say that it improves the feel of their rooms.')
C('RW-COE-190', D='The city was rebuilt and grew again in the sixteenth century, long after the plague.')
C('RW-COE-192', A='Patients in rooms facing trees requested less pain medication during their recovery than patients in rooms facing a wall.')
C('RW-COE-194', D='Sediment layers above and below the ash layer contain pollen from forest plants that grew around the lake.')
C('RW-COE-195', B='Brightly colored caterpillars are larger, on average, than dull-colored caterpillars of closely related species.')
C('RW-COE-196', B='The moss is commonly found on the north side of trees, where it receives less direct sunlight.')
C('RW-COE-197', C='Many property owners in the city opposed the tax when it was first proposed, arguing that it was unfair.')
C('M2026PRW-M1-011', D='On clear nights, robins can orient themselves using the positions of the stars, and they become less accurate when clouds hide the night sky from view.')
C('M2026PRW-M2-010', B='Moths visited the flowers more often on warm nights than on cool nights, regardless of how much ultraviolet light the petals of the flowers reflected back.')
C('M2026PRW-M2-012', C='the hatching rate of uncaged nests fell sharply, from 61% in 2022 to only 27% in 2023, a year when predators were much more active around the nests.')
C('RW-INF-020', A='teenagers prefer visiting the library in the early morning.', B='adults stopped visiting the library in the evening.')
C('RW-INF-021', B='help penguins fly short distances over the water.', D='are used mainly for walking across the ice.')
C('RW-INF-022', A='must leave the pond before its surface freezes.', B='freeze solid along with the rest of the pond.')
C('RW-INF-023', B='sunny weather encourages people to shop online.', D='the company sells only raincoats and umbrellas.')
C('RW-INF-024', A='a sign that mountain gorillas live in warmer climates than other gorillas.', C='a result of mountain gorillas eating more fruit than other gorillas.')
C('RW-INF-025', A='green light is the most important color of light for plant growth.', B='white light contains no red or blue light at all.')
C('RW-INF-027', C='shoppers stopped buying other items in the store that month.', B='fruit prices at the store fell sharply during that month.')
C('RW-INF-028', B='only during summer heat waves, when roads are hottest.', A='after all of the snow on the roads has melted.')
C('RW-INF-048', B='night shifts have fewer patients than day shifts, so doctors working them have less experience.',
  D='patients treated by experienced doctors are generally more satisfied with the care they receive.')
C('RW-INF-049', B='reed warblers have evolved eggs that closely resemble the eggs of cuckoos.',
  D='reed warblers are unable to recognize their own eggs once a cuckoo egg is added.')
C('RW-INF-051', B='the plants’ leaves respond only to changes in temperature, not to light.',
  A='mimosa plants require constant darkness in order to survive and grow.')
C('RW-INF-052', B='prove that owning a dog causes people to exercise more often.', D='indicate that dogs prefer owners who are already physically active.')
C('RW-INF-053', B='proves that French had replaced English as the language of ordinary people.',
  D='shows that almost no one in England spoke English during that period.')
C('RW-INF-054', D='were faster than electric trains in deep tunnels.', B='were used in the deep tunnels until the 1950s.')
