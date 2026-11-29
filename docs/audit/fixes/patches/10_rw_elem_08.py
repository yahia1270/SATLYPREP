# Batch 10-08: elementary Transitions items rewritten at SAT level (academic two- or three-sentence texts,
# full explanation of the logical relationship, hints that explain why each wrong transition fails).
P = {}
W = 'Elementary-level item (one-line everyday sentences, hints like "No contrast.") rewritten at Digital SAT level with an academic text, a full explanation and specific hints.'
Q = 'Which choice completes the text with the most logical transition?'
def T(code, passage, choices, key, body, hints, difficulty='easy'):
    rwset(CUR, P, code, passage, choices, key, body, hints, prompt=Q, difficulty=difficulty, why=W)
def h(word, why): return f'"{word}" {why}'

T('RW-TRN-009', 'After nearly every country adopted the 1987 Montreal Protocol, which phased out chemicals that destroy ozone, global production of those chemicals fell by more than 98 percent. ______ the ozone layer is slowly recovering and is projected to return to its 1980 condition around the middle of this century.',
  ['However,', 'For example,', 'Similarly,', 'As a result,'], 'D',
  'The first sentence describes a cause (production of ozone-destroying chemicals fell sharply), and the second describes its effect (the ozone layer is recovering). "As a result" signals that the second idea follows from the first.',
  {'A': h('However', 'signals a contrast, but the ozone layer’s recovery is what one would expect after the chemicals were phased out.'),
   'B': h('For example', 'introduces an illustration, but the recovery is a consequence of the phase-out, not an example of it.'),
   'C': h('Similarly', 'introduces a parallel case, but the second sentence describes an effect of the first, not a similar event.')})
T('RW-TRN-010', 'Many desert animals avoid the most intense heat by being active mainly at night. ______ the kangaroo rat of the southwestern United States spends the day in a sealed underground burrow and comes out after dark to gather seeds.',
  ['Instead,', 'Therefore,', 'For example,', 'However,'], 'C',
  'The first sentence makes a general statement about desert animals, and the second describes one specific animal that behaves that way. "For example" introduces a specific case that illustrates a general claim.',
  {'A': h('Instead', 'signals a replacement or alternative, but the kangaroo rat follows the pattern described rather than replacing it.'),
   'B': h('Therefore', 'signals a conclusion, but the kangaroo rat’s behavior is an illustration of the general claim, not a conclusion drawn from it.'),
   'D': h('However', 'signals a contrast, but the kangaroo rat behaves exactly as the first sentence describes.')})
T('RW-TRN-011', 'Early forecasts predicted that Hurricane Patricia, which formed off the Pacific coast of Mexico in 2015, would strengthen only modestly before reaching land. ______ the storm intensified with unexpected speed, becoming within a single day one of the most powerful hurricanes ever recorded.',
  ['Similarly,', 'However,', 'Therefore,', 'For example,'], 'B',
  'The first sentence gives a prediction (modest strengthening), and the second describes what actually happened, which was the opposite (rapid, record-setting intensification). "However" signals this contrast between expectation and outcome.',
  {'A': h('Similarly', 'signals a parallel idea, but the storm’s behavior contradicted the forecast.'),
   'C': h('Therefore', 'signals a result, but the rapid intensification did not follow from the forecast; it went against it.'),
   'D': h('For example', 'introduces an illustration, but the second sentence contradicts the first rather than illustrating it.')})
T('RW-TRN-012', 'To extract DNA from strawberries in a classroom lab, students first mash the fruit in a bag with a solution of dish soap and salt, which breaks open the cells. ______ they filter the mixture through cheesecloth to remove the solid pulp. Finally, they pour cold alcohol over the liquid, causing strands of DNA to collect at the surface.',
  ['However,', 'Next,', 'In contrast,', 'For example,'], 'B',
  'The text describes a procedure in order: "first," then a middle step, then "Finally." The blank introduces the second step, so a sequence word is needed. "Next" places filtering after mashing and before adding alcohol.',
  {'A': h('However', 'signals a contrast, but filtering is simply the next step in the procedure.'),
   'C': h('In contrast', 'signals a difference between two things, but the text lists steps in a sequence.'),
   'D': h('For example', 'introduces an illustration, but filtering is a separate step, not an example of mashing the fruit.')})
T('RW-TRN-013', 'Cheetahs are built for short bursts of speed rather than for endurance. ______ a cheetah usually gives up a chase after less than a minute, because its body temperature rises to dangerous levels during a sprint.',
  ['Otherwise,', 'In fact,', 'However,', 'Instead,'], 'B',
  'The first sentence says cheetahs are built for short bursts, not endurance, and the second gives a striking detail that reinforces that claim: they usually stop chasing within a minute. "In fact" introduces information that supports and strengthens the preceding statement.',
  {'A': h('Otherwise', 'means "if not," but the second sentence does not describe what would happen under different conditions.'),
   'C': h('However', 'signals a contrast, but giving up a chase quickly is consistent with lacking endurance.'),
   'D': h('Instead', 'signals a replacement, but the second sentence adds support rather than replacing an idea.')})
T('RW-TRN-014', 'The architects originally planned to cover the new library’s exterior in imported marble. When a supply shortage tripled the price of the stone, they decided not to delay construction. ______ they used limestone quarried less than fifty kilometers from the building site.',
  ['Similarly,', 'For example,', 'Instead,', 'In addition,'], 'C',
  'The architects abandoned their plan to use imported marble, and the final sentence names what they used in its place. "Instead" signals that one option replaced another.',
  {'A': h('Similarly', 'signals a parallel idea, but limestone replaced the marble rather than resembling the original plan.'),
   'B': h('For example', 'introduces an illustration, but the limestone is a substitute, not an example.'),
   'D': h('In addition', 'adds something to the original plan, but the limestone replaced the marble rather than supplementing it.')})
T('RW-TRN-015', 'Water expands by about 9 percent when it freezes. When water seeps into a crack in a rock and then freezes, the expanding ice presses outward against the sides of the crack. ______ repeated cycles of freezing and thawing can gradually split even large boulders apart.',
  ['Instead,', 'For example,', 'However,', 'Therefore,'], 'D',
  'The first two sentences explain a mechanism (freezing water expands and pushes on a crack), and the last sentence states the consequence (repeated freezing can split rocks). "Therefore" signals a conclusion that follows from the preceding explanation.',
  {'A': h('Instead', 'signals a replacement, but the splitting of boulders follows from the mechanism rather than replacing it.'),
   'B': h('For example', 'introduces an illustration, but the last sentence states the result of the process, not an example of it.'),
   'C': h('However', 'signals a contrast, but the splitting of boulders is exactly what the explanation leads one to expect.')})
T('RW-TRN-016', 'In 1859, a powerful solar storm known as the Carrington Event sent bursts of charged particles toward Earth that induced strong electric currents in telegraph wires. ______ telegraph operators across Europe and North America reported sparks leaping from their equipment, and some lines carried messages even after being disconnected from their batteries.',
  ['Consequently,', 'For example,', 'However,', 'Similarly,'], 'A',
  'The first sentence explains that the storm induced strong currents in telegraph wires, and the second describes what happened because of those currents. "Consequently" signals that the second sentence describes effects of the first.',
  {'B': h('For example', 'introduces an illustration, but the operators’ reports describe effects of the currents rather than examples of the storm.'),
   'C': h('However', 'signals a contrast, but sparks and unpowered messages are what strong induced currents would produce.'),
   'D': h('Similarly', 'signals a parallel case, but the second sentence describes results of the first, not a comparable event.')})
T('RW-TRN-017', 'Most frogs lay hundreds or even thousands of eggs at a time and leave them unattended. ______ the strawberry poison frog of Central America lays only a few eggs at a time and carries each newly hatched tadpole on its back to a separate small pool of water.',
  ['Similarly,', 'For example,', 'In contrast,', 'Therefore,'], 'C',
  'The first sentence describes the typical frog (many eggs, no care), and the second describes a frog that behaves very differently (few eggs, careful transport of each tadpole). "In contrast" signals that difference.',
  {'A': h('Similarly', 'signals a likeness, but the strawberry poison frog behaves very differently from most frogs.'),
   'B': h('For example', 'introduces a case that illustrates the first sentence, but this frog is an exception to it.'),
   'D': h('Therefore', 'signals a conclusion, but the poison frog’s behavior does not follow from how most frogs behave.')})
T('RW-TRN-018', 'In the weeks before presenting her research at an international conference, a graduate student rehearsed her talk repeatedly in front of her lab group, revising her slides after each session. ______ she delivered the presentation smoothly and answered every question from the audience with confidence.',
  ['As a result,', 'However,', 'Instead,', 'For example,'], 'A',
  'The first sentence describes careful preparation, and the second describes a smooth presentation that the preparation made possible. "As a result" signals that the second sentence describes an outcome of the first.',
  {'B': h('However', 'signals a contrast, but a smooth presentation is what the careful preparation would lead one to expect.'),
   'C': h('Instead', 'signals a replacement, but the presentation followed from the rehearsals rather than replacing them.'),
   'D': h('For example', 'introduces an illustration, but the presentation is an outcome of the rehearsals, not an example of them.')})
T('RW-TRN-019', 'Some fruits, such as bananas and avocados, continue to ripen after they are picked because they release ethylene, a gas that triggers ripening. ______ fruits such as grapes and cherries stop ripening once they are removed from the plant.',
  ['Therefore,', 'For example,', 'In contrast,', 'As a result,'], 'C',
  'The first sentence describes fruits that keep ripening after harvest, and the second describes fruits that do not. "In contrast" signals the difference between the two groups.',
  {'A': h('Therefore', 'signals a conclusion, but grapes stopping ripening does not follow from bananas continuing to ripen.'),
   'B': h('For example', 'introduces an illustration of the first sentence, but grapes and cherries are a contrasting case.'),
   'D': h('As a result', 'signals an effect, but the behavior of grapes and cherries is not caused by that of bananas and avocados.')})
T('RW-TRN-027', 'Organizers had planned to hold the open-air jazz festival on the lawn of the city’s riverside park. ______ two days of heavy rain flooded the lawn, forcing them to move every performance into the convention center downtown.',
  ['For example,', 'However,', 'Similarly,', 'Therefore,'], 'B',
  'The first sentence states the plan, and the second describes an event that disrupted it and forced a change. "However" signals that contrast between the plan and what happened.',
  {'A': h('For example', 'introduces an illustration, but the flooding interrupted the plan rather than illustrating it.'),
   'C': h('Similarly', 'signals a parallel idea, but the flood went against the plan.'),
   'D': h('Therefore', 'signals a result, but the flooding was not caused by the organizers’ plan.')})
T('RW-TRN-028', 'Penguins are superb swimmers; emperor penguins can dive deeper than 500 meters and stay underwater for more than twenty minutes. ______ penguins are completely unable to fly, since their short, stiff wings work as flippers rather than as wings for flight.',
  ['Therefore,', 'For example,', 'Similarly,', 'However,'], 'D',
  'The first sentence emphasizes what penguins do exceptionally well (swimming), and the second states something they cannot do at all (fly). "However" signals the contrast between these two facts.',
  {'A': h('Therefore', 'signals a conclusion, but being unable to fly does not follow from being a strong swimmer.'),
   'B': h('For example', 'introduces an illustration, but inability to fly is not an example of swimming ability.'),
   'C': h('Similarly', 'signals a parallel idea, but the second sentence contrasts with the first.')})
T('RW-TRN-029', 'Between 2016 and 2019, the city of Medellín, Colombia, planted thousands of trees and shrubs along its roads and streams to create a network of shaded "green corridors." ______ average temperatures along those corridors fell by roughly two degrees Celsius.',
  ['Nevertheless,', 'Meanwhile,', 'For instance,', 'As a result,'], 'D',
  'The first sentence describes an action (planting shade trees along corridors), and the second reports its effect (lower temperatures along those corridors). "As a result" signals cause and effect.',
  {'A': h('Nevertheless', 'signals that something happened despite the previous point, but cooling is the expected effect of planting shade.'),
   'B': h('Meanwhile', 'introduces a separate event happening at the same time, but the cooling was caused by the planting.'),
   'C': h('For instance', 'introduces an example, but the drop in temperature is a result of the planting, not an example of it.')})
T('RW-TRN-030', 'To protect its fragile fourteenth-century frescoes from humidity, the chapel admits no more than twenty-five visitors at a time, and each group may stay for only fifteen minutes. ______ visitors who arrive without a reservation during the busy summer months are often turned away.',
  ['Similarly,', 'Therefore,', 'However,', 'For example,'], 'B',
  'The first sentence describes strict limits on how many people can visit, and the second describes a consequence of those limits (walk-in visitors are often turned away). "Therefore" signals that the second idea follows from the first.',
  {'A': h('Similarly', 'signals a parallel idea, but turning visitors away is a consequence of the limits, not a similar rule.'),
   'C': h('However', 'signals a contrast, but turning visitors away is what the limits would lead one to expect.'),
   'D': h('For example', 'introduces an illustration, but the second sentence states a result of the rule.')})
T('RW-TRN-031', 'Spiders are often mistaken for insects because both are small animals with jointed legs and hard outer skeletons. ______ spiders belong to a different group, the arachnids, which have eight legs and two main body segments rather than six legs and three.',
  ['Similarly,', 'For instance,', 'Therefore,', 'However,'], 'D',
  'The first sentence explains why spiders are mistaken for insects (their similarities), and the second corrects that mistake by pointing out how they differ. "However" signals this contrast.',
  {'A': h('Similarly', 'signals a likeness, but the second sentence explains how spiders differ from insects.'),
   'B': h('For instance', 'introduces an example of the first sentence, but the second sentence corrects it.'),
   'C': h('Therefore', 'signals a conclusion, but the shared features in the first sentence would not lead to the differences in the second.')})
T('RW-TRN-032', 'Unlike most substances, water is less dense as a solid than as a liquid. ______ ice forms on the surface of a lake rather than at the bottom, insulating the water beneath it and allowing fish to survive the winter.',
  ['However,', 'Instead,', 'Consequently,', 'For example,'], 'C',
  'The first sentence states a property of water (ice is less dense than liquid water), and the second describes an effect of that property (ice floats and forms at the surface). "Consequently" signals that the second idea follows from the first.',
  {'A': h('However', 'signals a contrast, but ice floating is exactly what lower density would cause.'),
   'B': h('Instead', 'signals a replacement, but the second sentence describes a consequence, not an alternative.'),
   'D': h('For example', 'introduces an illustration, but ice forming at the surface is a result of the property, not a separate example of it.')})
T('RW-TRN-033', 'The public library’s digital-access program offers free weekly classes in basic computer skills for adults. ______ the program lends laptops and wireless hotspots to residents who do not have internet access at home.',
  ['As a result,', 'Instead,', 'In addition,', 'However,'], 'C',
  'Both sentences describe services that the program offers: classes, and laptop and hotspot loans. "In addition" signals that the second sentence adds another item to the first.',
  {'A': h('As a result', 'signals an effect, but lending laptops is not caused by offering classes; it is a second service.'),
   'B': h('Instead', 'signals a replacement, but the program offers both services, not one in place of the other.'),
   'D': h('However', 'signals a contrast, but the second service fits with the first rather than contrasting with it.')})
T('RW-TRN-034', 'Elephants have an extraordinarily keen sense of smell, with more genes devoted to detecting odors than any other mammal studied so far. ______ in one experiment, elephants could tell which of two buckets held more sunflower seeds using smell alone.',
  ['However,', 'Similarly,', 'Instead,', 'In fact,'], 'D',
  'The first sentence claims that elephants have an extraordinary sense of smell, and the second offers striking evidence that supports and strengthens that claim. "In fact" introduces such support.',
  {'A': h('However', 'signals a contrast, but the experiment supports the claim about elephants’ sense of smell.'),
   'B': h('Similarly', 'signals a parallel case, but the experiment provides evidence for the same claim rather than a comparable one.'),
   'C': h('Instead', 'signals a replacement, but the experiment adds support rather than replacing an idea.')})
T('RW-TRN-035', 'The national team trained at high altitude for a full month before the tournament, hoping to build the endurance it would need for matches played in thin mountain air. ______ the team lost its opening match, in part because several players were still recovering from illness.',
  ['Even so,', 'As a result,', 'For example,', 'Therefore,'], 'A',
  'The first sentence describes careful preparation that should have helped the team, and the second reports a loss despite that preparation. "Even so" signals that something happened despite what came before.',
  {'B': h('As a result', 'signals that the loss was caused by the training, but the training was meant to help the team win.'),
   'C': h('For example', 'introduces an illustration, but the loss is not an example of the team’s preparation.'),
   'D': h('Therefore', 'signals a conclusion that follows from the training, but losing does not follow from preparing well.')})
