# Batch 12-11: Rhetorical Synthesis items with thin explanations / answer-length cues.
P = {}
def KC(c): return CUR[c]['choice' + CUR[c]['correctChoice']]
def R(code, goal, keywhy, hints, choices=None):
    k = CUR[code]['correctChoice']
    body = f'The goal is to {goal}. Choice {k} does this: {keywhy} ' + ' '.join(f'Choice {L} {h[0].lower() + h[1:]}' for L, h in sorted(hints.items()))
    hints = {L: 'This choice ' + h[0].lower() + h[1:] for L, h in hints.items()}
    rwext(CUR, P, code, '', '', body, hints, choices=choices)

R('RW-RSY-025', 'explain the wall’s purpose', 'it states that the wall was built to protect against invasions from the north.',
  {'A': 'Gives when most of the wall was built, not why it was built.', 'B': 'Describes how long construction took, not the wall’s purpose.', 'C': 'Gives the wall’s length, not its purpose.'})
R('RW-RSY-026', 'emphasize how small the first modern Olympics were', 'it gives the small number of athletes (about 240) and nations (14), and "only" emphasizes the size.',
  {'A': 'Concerns the 1900 Games, not the size of the 1896 Games.', 'B': 'Describes who competed, not how many.', 'D': 'Gives the date and place but nothing about size.'},
  choices=['Women first competed in the modern Olympic Games four years later, at the 1900 Games in Paris.',
           'All of the athletes who competed at the 1896 Olympic Games in Athens were men.', KC('RW-RSY-026'),
           'The first modern Olympic Games were held in Athens, Greece, in the spring of 1896.'])
R('RW-RSY-027', 'emphasize the range of temperatures on Mercury', 'it gives both extremes, about 430°C by day and about −180°C at night.',
  {'A': 'Gives Mercury’s position but no temperatures.', 'C': 'Mentions the thin atmosphere but gives no temperatures.', 'D': 'Gives only the daytime extreme, so it does not show a range.'},
  choices=['Mercury, the smallest planet in the solar system, is also the planet closest to the Sun.', KC('RW-RSY-027'),
           'Mercury, the planet closest to the Sun, has almost no atmosphere to hold in heat.', 'During the day, temperatures on the surface of Mercury reach about 430°C.'])
R('RW-RSY-028', 'contrast early reactions to the tower with its current status', '"Although" sets the artists’ early opposition against the tower’s present popularity.',
  {'A': 'Gives only the current status, so there is no contrast.', 'C': 'Gives only the early reaction, so there is no contrast.', 'D': 'Gives the date and occasion but neither reaction nor status.'},
  choices=['Completed in 1889, the Eiffel Tower is now one of the most visited monuments in the world.', KC('RW-RSY-028'),
           'When the Eiffel Tower was being built, many Parisian artists signed a petition opposing it.', 'The Eiffel Tower was completed in 1889 as the centerpiece of the World’s Fair in Paris.'])
R('RW-RSY-029', 'explain why sloths can survive on leaves', 'it connects their slow metabolism to their ability to live on a low-energy diet of leaves.',
  {'A': 'Describes how often sloths come to the ground, not why they can live on leaves.', 'C': 'Describes where sloths spend their lives, not why they can live on leaves.', 'D': 'Describes how slowly sloths move, not why their diet is enough.'})
R('RW-RSY-030', 'emphasize how hot lightning is', 'it gives the temperature, about 30,000°C, and compares it with the surface of the Sun.',
  {'B': 'Explains the cause of thunder, not how hot lightning is.', 'C': 'Describes how often lightning strikes, not its temperature.', 'D': 'Describes how common lightning is, not its temperature.'},
  choices=[KC('RW-RSY-030'), 'The extremely rapid heating of air by a lightning bolt is what produces the sound of thunder.',
           'Lightning strikes somewhere on Earth about 100 times every second, or millions of times a day.', 'Lightning is one of the most common weather events on Earth, occurring during every thunderstorm.'])
R('RW-RSY-031', 'emphasize the scale of the effort to build the Taj Mahal', 'it gives both the long construction time, about twenty years, and the large workforce of some 20,000 people.',
  {'B': 'Explains why the Taj Mahal was built, not the scale of the effort.', 'C': 'Gives the location and builder, not the scale of the work.', 'D': 'Gives only the location.'},
  choices=[KC('RW-RSY-031'), 'The Mughal emperor Shah Jahan built the Taj Mahal in memory of his wife.',
           'The Taj Mahal, located in Agra, India, was built by the emperor Shah Jahan.', 'The Taj Mahal stands on the bank of a river in the city of Agra, India.'])
R('RW-RSY-047', 'explain how glass frogs avoid predators while sleeping', 'it connects the mechanism (hiding red blood cells in the liver) to the result (near invisibility that helps them avoid predators).',
  {'A': 'Describes the frogs and their habitat but not how they avoid predators.', 'C': 'Describes the frogs’ transparent skin but not how they avoid predators while sleeping.', 'D': 'Gives the mechanism but not how it helps the frogs avoid predators.'})
R('RW-RSY-050', 'describe a vocal technique Fitzgerald was known for', 'it names scat singing and explains that it involves improvising wordless syllables.',
  {'B': 'Concerns her repertoire, not a vocal technique.', 'C': 'Concerns her albums, not a vocal technique.', 'D': 'Concerns her awards and reputation, not a vocal technique.'})
R('RW-RSY-057', 'emphasize the extent of Ibn Battuta’s travels', 'it gives the distance (about 120,000 kilometers), the time span, and the many regions he visited.',
  {'A': 'Concerns his account of his travels, not how far he traveled.', 'B': 'Concerns the Rihla, not the extent of his travels.', 'D': 'Concerns his birth and profession, not his travels.'})
R('RW-RSY-059', 'emphasize that Chisholm achieved two historic firsts', 'it names both firsts: first Black woman elected to Congress (1968) and first Black candidate to seek a major party’s presidential nomination (1972).',
  {'A': 'Concerns the number of delegates she won, not her historic firsts.', 'B': 'Concerns her slogan and mentions only her presidential run.', 'D': 'Concerns her campaign slogan, not her historic firsts.'},
  choices=['At the 1972 Democratic National Convention, Shirley Chisholm won the support of 152 delegates.',
           'In 1972, Shirley Chisholm ran for president under the campaign slogan "Unbought and Unbossed."', KC('RW-RSY-059'),
           'Elected to Congress in 1968, Shirley Chisholm ran for president four years later with the slogan "Unbought and Unbossed."'])
R('RW-RSY-060', 'explain why mangroves matter for fighting climate change', 'it explains that mangroves store large amounts of carbon, which keeps it out of the atmosphere.',
  {'A': 'Concerns erosion, not climate change.', 'B': 'Describes the roots without connecting them to climate change.', 'C': 'Describes the loss of mangroves, not why they matter for climate.'},
  choices=['Mangroves’ tangled roots slow incoming waves, which reduces erosion along tropical coastlines.',
           'Mangrove forests, which grow along tropical coastlines, are known for their dense, tangled roots.',
           'About a third of the world’s mangrove forests have been lost since the middle of the twentieth century.', KC('RW-RSY-060')])
R('RW-RSY-062', 'explain why so many copies of the print exist', 'it explains that, as a woodblock print, it could be reproduced thousands of times from the same carved blocks.',
  {'B': 'Describes the image, not why many copies exist.', 'C': 'Concerns the print’s influence, not why many copies exist.', 'D': 'Describes the image and date, not why many copies exist.'})
R('RW-RSY-064', 'emphasize that Korematsu’s conviction was eventually overturned', 'it contrasts the 1944 ruling with the 1983 decision that overturned the conviction.',
  {'A': 'Describes his refusal and conviction but omits the reversal.', 'B': 'Gives only the 1944 ruling that upheld the conviction.', 'D': 'Describes his background and refusal but omits the reversal.'})
R('RW-RSY-065', 'explain how monarchs’ diet protects them from predators', 'it connects the milkweed diet to stored toxins and then to birds learning to avoid monarchs.',
  {'B': 'Describes milkweed but does not mention monarchs or predators.', 'C': 'Describes the diet but not how it protects monarchs.', 'D': 'Describes birds’ reaction but not the diet that causes it.'},
  choices=[KC('RW-RSY-065'), 'Milkweed plants contain toxic chemicals that only a few kinds of insects are able to tolerate.',
           'Monarch caterpillars feed only on milkweed plants, which contain chemicals that are toxic to many animals.',
           'Birds that eat monarch butterflies often vomit afterward and then avoid monarchs in the future.'])
R('RW-RSY-066', 'highlight what was unusual about the 1918 pandemic', 'it identifies how the pandemic differed from most flu strains (it was especially deadly for healthy young adults) and offers a possible reason.',
  {'A': 'Gives the death toll, which shows scale but not what was unusual about it.', 'B': 'Gives the pandemic’s scale but not how it differed from other flu strains.', 'D': 'Gives the infection rate, not what was unusual about the pandemic.'})
R('RW-RSY-067', 'explain the subject of The Migration Series', 'it states what the series depicts: the movement of more than a million Black Americans from the rural South to northern cities.',
  {'A': 'Gives the number of panels, not the subject.', 'B': 'Gives the dates and size, not the subject.', 'D': 'Concerns Lawrence’s parents, not what the series depicts.'},
  choices=['The Migration Series, which Jacob Lawrence completed in 1941, consists of sixty painted panels.',
           'Jacob Lawrence painted The Migration Series, a sixty-panel work, over two years, from 1940 to 1941.', KC('RW-RSY-067'),
           'Jacob Lawrence’s parents had moved north from the rural South when he was a child.'])
R('RW-RSY-068', 'emphasize how quickly kelp grows', 'it gives the growth rate of up to 60 centimeters in a single day.',
  {'A': 'Concerns carbon absorption, not growth rate.', 'B': 'Concerns habitat, not how fast kelp grows.', 'C': 'Concerns habitat, not how fast kelp grows.'})
