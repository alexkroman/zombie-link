// What the game says about its world, taken word for word from LORE.md (the source: change it there first).
// Every relic belongs to one side, and only that side knows its story.
const RELIC_NOTES = {
 "A FAMILY PHOTO": {
  "side": "human",
  "story": "Five people stand on a wooden porch, squinting against a bright afternoon, the smallest child turned toward something beyond the frame's left edge. It lay inside a safe-deposit box beside the deed to a house on a street no one at Nine can locate. Someone wrote five names in ink across the back, and later drew a single steady line through one of them."
 },
 "A FAMILY CORD": {
  "side": "visitor",
  "story": "A length of braided fiber bearing thirty-six knots, one for each generation of a lamp-line since home, the final knot drawn tight the year of arrival. That line kept a cabin on Deck Three for nine hundred years. Enough unknotted thread remains at the tail for forty generations more."
 },
 "A MUSIC BOX": {
  "side": "human",
  "story": "Its brass comb plays eleven clear notes, then catches on a bent tooth and waits. A jeweler placed it in his own safe-deposit box with a folded slip: For Ana, when she is old enough. Hale played it over Nine's radio every evening of the war, so the children would have an hour to mark bedtime by."
 },
 "A KNOTTED SONG": {
  "side": "visitor",
  "story": "A lullaby worked into fine thread so a pilot might carry it inside a rig. It runs eleven notes, taken from human radio during the war years. The row that raises a child ties it to the rail of the child's first frame, and the shore-born believe the sudden silence is part of the tune."
 },
 "A POCKET RADIO": {
  "side": "human",
  "story": "A small receiver with its tuning dial taped across the emergency band and a cloth strap mended twice with fishing line. The woman who owned it sat beside the shelter doors at the same hour every day of the first year, copying into a spiral notebook. Nine kept the radio, though the notebook was left behind in the move."
 },
 "A VISITOR LETTER": {
  "side": "visitor",
  "story": "The message we sent after the Night: who we were, why our drive had pointed toward the shore, and that we had fired no weapon. We read it aloud on their emergency band at the same hour every day for a full year. This copy rode inside a rig through the war, its opening knots worn smooth from being drawn through a hold."
 },
 "A PAPER CRANE": {
  "side": "human",
  "story": "A bird folded from a yellow sheet of civil-defense evacuation orders; step four remains legible along the underside of one wing. Nine has folded four hundred and twelve cranes since, and long ago stopped naming the occasion. This is the first one made, and its left wing turns backward where the folder's thumb slipped."
 },
 "A THREAD CRANE": {
  "side": "visitor",
  "story": "A paper bird copied in stiffened cord by a pilot who pulled the original from a burned wreck. The fold of one wing came out reversed, and every bird tied in the camp since has kept the error. We do not know what purpose the humans keep them for; ours hang beside the air-plant intakes and turn while the fans draw."
 },
 "A GLASS FEATHER": {
  "side": "human",
  "story": "Pale beach sand fused into the shape of a gull's primary feather, clear at the quill and smoked gray toward the tip. Nine teaches that a warhead bound for the port fell short and vitrified the shore. A diver gathered the pieces to sell as charms through the war, and kept the cleanest one for himself."
 },
 "A HULL TILE": {
  "side": "visitor",
  "story": "A ceramic plate from the Ember's outer skin, one face glazed with melted silica. The hull section it belonged to broke apart in upper air with fourteen people aboard, and we watched it burn before it could reach the ground. One of our rigs lifted this from dry earth far inland, and we cannot account for the distance."
 },
 "A MESSAGE BOTTLE": {
  "side": "human",
  "story": "The folded slip inside reads that the water at the north pier still runs sweet, and asks the finder to pass word along the coast. It came ashore during the first spring, though by the time anyone walked to the pier the well had already turned bitter. Nine kept the bottle and pressed the cork back in."
 },
 "A MESSAGE FLOAT": {
  "side": "visitor",
  "story": "A sealed buoy the size of a closed hold, with our letter knotted inside its hollow core. We dropped forty into their coastal waters during the first year. This one was unsealed once with care, and closed again by hands that did not know our twist."
 },
 "A DOG TAG": {
  "side": "human",
  "story": "A stamped name, a service number, and a blood type on thin steel. Scratched across the reverse with the point of a nail or a knife: IT WASN'T THEM. The beaded chain was severed cleanly with wire cutters, not snapped."
 },
 "A WOVEN NAME": {
  "side": "visitor",
  "story": "A human name knotted in cord, copied stroke by stroke by a pilot who could not read the letters. In the fourth year a human walked toward one of our rigs by the river with both hands held open and empty, and fell before reaching it. We tie the names of our dead into our frames, and this was the first name that did not belong to a lamp-line."
 },
 "A BENT MEDAL": {
  "side": "human",
  "story": "For Valor in the Defense of the Upper Districts, cast in heavy bronze on a faded ribbon. Every crew member at one Ridgeline battery received one in the first year, and most still pin it to their coats on the day of the Night. This one has been folded nearly double, with the jaw-marks of a bench vise bitten into the rim."
 },
 "A WATCH LOG": {
  "side": "visitor",
  "story": "Ixil's watch record for the Night, knotted as the hours passed. The knots crowd tighter together toward the end, and every span closes on the same short mark for hull breach. Ixil had a copy tied into every rig during the war, in case a human ever asked what had been seen from above."
 },
 "A BUS PASS": {
  "side": "human",
  "story": "A laminated card valid for the month of the Night on Route 9. That evening the final Route 9 bus drove past the end of its line with forty passengers aboard and came to rest beneath the concrete interchange at Exit Nine. The driver has never asked for the pass back."
 },
 "A SHUTTLE LIST": {
  "side": "visitor",
  "story": "Forty names chosen by lot for the first crewed shuttle down to the shore. No shuttle ever left the bay. Thessa is the lamp of one of the forty, and tied the list into her rig so their names would at least touch the ground."
 },
 "A DOOR KEY": {
  "side": "human",
  "story": "A brass key to Apartment 4C, 31 Alder Street, a building that fell in the first week of fires. Its owner left the spare in a safe-deposit box before traveling to stay with a sister for a week—the week of the Night. Pilots still try it in intact apartment locks when they pass one."
 },
 "A DECK THREE KEY": {
  "side": "visitor",
  "story": "The Ember was built without locks, for on a ship every door belongs to the whole hull. When Deck Three's air began to fail, we sealed the bulkhead and cut a key—the first in nine hundred years—so no one would slip back for what they had left behind. Someone who had slept on that deck carried a copy in their rig."
 },
 "A ROAD ATLAS": {
  "side": "human",
  "story": "A highway map with a route to Lake Ellery traced in yellow marker, and a pale coffee ring drying across page forty. The first interchange outside Carrow is circled in ballpoint pen, where the print numbers it Exit 31. A family meant to take that road the morning after the Night."
 },
 "A VOYAGE MAP": {
  "side": "visitor",
  "story": "The Ember's nine-hundred-year passage knotted along one continuous cord; drawn through a hold from end to end, it takes most of a day to read. Near the final span sit two knots for the landing, side by side, and only the second one is true. We tied a copy into the first rigs we sent down."
 },
 "A FIELD NOTE": {
  "side": "human",
  "story": "A single ruled page folded small enough to ride inside a boot: \"Six of them, blowing a horn over and over, like they wanted us to hear.\" The rest of the notebook remains at Exit Four."
 },
 "A LANDING LAMP": {
  "side": "visitor",
  "story": "A cabin lamp fitted with a braided carrying loop, its wick burned down to the brass collar. The six carried it down with them, lit against the dawn. It is the only thing they brought that has returned to us."
 },
 "A CEASEFIRE FLAG": {
  "side": "human",
  "story": "A cotton bedsheet lashed to a length of copper pipe, with two blackened holes burned through its center. In the fifth year a Nine pilot walked a rig toward a Visitor frame by the river holding it upright, and the Visitor frame opened fire. Nine's crews dragged it back out of the wreckage themselves."
 },
 "A WHITE RAG": {
  "side": "visitor",
  "story": "A narrow strip of white cloth, knotted at one end to tie around a rig's limb. In the fifth year a human rig advanced on one of ours by the river behind a white sheet and fired from its cover; once we learned what white cloth is meant to signify among them, we issued a strip to every frame. The oldest strips in the camp were all cut from a single sheet."
 },
 "A HEADSET": {
  "side": "human",
  "story": "A pilot's headset, the foam cushion over the left ear worn down to the plastic shell. The rig it once guided has walked the city alone for nine years, caching its salvage in one bank vault under a war order no one rescinded. This lay inside that vault, its cable cleanly severed."
 },
 "A COLD STAR-LAMP": {
  "side": "visitor",
  "story": "A cabin lamp whose wick has never been lit on the shore. Its pilot sent it down inside their rig, and the frame went on working for a year after the pilot died, caching what it gathered as it had been instructed. A hook remains open for it in the camp's corridor."
 },
 "A RED KITE": {
  "side": "human",
  "story": "A twelve-year-old flew it from a flat roof during the first spring, while the sky hung brown with ash, so anyone left alive would see where people were. She sent it up every clear afternoon for a month. Her family brought it with them to Nine, the twine still knotted to a wooden chair leg."
 },
 "A SIGNAL MIRROR": {
  "side": "visitor",
  "story": "A small hand mirror from a cabin aboard the Ember. During the first spring someone held it to a viewport on every pass for a month, flashing sunlight toward one red speck on a brown coast. Twenty-nine tally marks are scratched into the silvering on the back."
 },
 "A WEATHER VANE": {
  "side": "human",
  "story": "A cast-iron rooster with a county deed number stamped beneath one claw. A family unbolted it from their barn in the hills east of Carrow during the first year, intending to set it back up when the rain cleared. Their grandchildren at Nine can still point out the ridge from the overpass."
 },
 "A SEED CASE": {
  "side": "visitor",
  "story": "A tray of four hundred cells, each sized to hold a single pioneer seed, its outer rim scorched black along one edge. Every brass catch stands open. It rode on the machine that planted the first fields."
 },
 "A BIRTH SCALE": {
  "side": "human",
  "story": "A brass spring scale with a canvas sling, its dial in kilograms and a grease-pencil line drawn across it just under two. Nine's first midwife weighed every child born at Nine on it for nine years, and wrote a name in her book only for those above the line. The sling has been patched with a square cut from an east-wall pilot's coat."
 },
 "A COLD COUNT": {
  "side": "visitor",
  "story": "A short cord from the tenders on Deck Four, tying how many eggs the cold store can keep on the amps the air-plants spare it. The first number is tied plain; beside it, in the knot-form for a correction, a smaller one, and beside that a smaller one again. The last knot is tied in a different hand, and tighter."
 },
 "A PATROL CARD": {
  "side": "human",
  "story": "A laminated card from Carrow's civil-defense office giving one security unit its route: forty-one blocks, in order, with no leave to stray but for an alarm. It sat in a city clerk's deposit box with his pay slips. Across the bottom, in pencil from a later year, someone has traced the route a yellow one actually walked, and it is not the one printed."
 },
 "A WATCHER TALLY": {
  "side": "visitor",
  "story": "A cord a pilot tied in a rig through the eighth year of the war, one knot each time a yellow watcher came round a corner, faced the rig, and went on without firing. There are thirty-one knots, and beside the last a correction knot, the form used for a thing counted wrongly. It was found tied to the inside of a vault door, on the side the watchers guard."
 }
};
// the buyers' jobs on the wall channel (see Bounties): each match, three of each side's are offered
const BOUNTIES = {
 "human": [
  {
   "id": "water",
   "name": "PURIFIER PARTS",
   "desc": "HAUL: GET OUT WITH 250 SALVAGE",
   "pay": 200,
   "goal": "banked",
   "n": 250,
   "why": "Purifier 4 is down again, and Nine drinks what the purifiers make."
  },
  {
   "id": "copper",
   "name": "COPPER RUN",
   "desc": "HAUL: GET OUT WITH 350 SALVAGE",
   "pay": 200,
   "goal": "banked",
   "n": 350,
   "why": "The purifiers' pumps eat copper faster than anything else."
  },
  {
   "id": "truck",
   "name": "FULL TRUCK",
   "desc": "HAUL: GET OUT WITH A FULL BAG",
   "pay": 200,
   "goal": "full",
   "why": "The truck runs out to the wall once a week, and Nine wants it full."
  },
  {
   "id": "clear",
   "name": "CLEAR THE FIELD",
   "desc": "HUNT: DOWN 2 RIGS",
   "pay": 400,
   "goal": "kills",
   "n": 2,
   "why": "Fewer rigs in the city leave more for Nine's next window."
  },
  {
   "id": "three",
   "name": "THREE DOWN",
   "desc": "HUNT: DOWN 3 RIGS",
   "pay": 400,
   "goal": "kills",
   "n": 3,
   "why": "Nine pays most for a city with no one else in it."
  },
  {
   "id": "council",
   "name": "THE COUNCIL'S ASK",
   "desc": "HAUL: GET OUT WITH A RELIC",
   "pay": 200,
   "goal": "relics",
   "n": 1,
   "why": "The council pays for relics, and no one at Nine asks why."
  },
  {
   "id": "bank",
   "name": "BANK JOB",
   "desc": "HAUL: CRACK A VAULT",
   "pay": 200,
   "goal": "vaults",
   "n": 1,
   "why": "Bank vaults hold what the war cached, and Nine wants it before the Visitors reach it."
  },
  {
   "id": "sweep",
   "name": "SWEEP THE BLOCK",
   "desc": "HAUL: OPEN 6 CRATES",
   "pay": 100,
   "goal": "crates",
   "n": 6,
   "why": "Wire, cells, filters: Nine needs the small things most."
  },
  {
   "id": "yellow",
   "name": "THE YELLOW ONES",
   "desc": "HUNT: DOWN A SENTRY",
   "pay": 100,
   "goal": "sentries",
   "n": 1,
   "why": "A sentry is a security robot full of sound parts."
  },
  {
   "id": "quick",
   "name": "IN AND OUT",
   "desc": "HAUL: GET OUT WITH 100 SALVAGE WITHIN 1:30",
   "pay": 200,
   "goal": "fast",
   "n": 90,
   "min": 100,
   "why": "Nine pays more for a load that clears the wall before the fighting starts."
  },
  {
   "id": "scratch",
   "name": "NOT A SCRATCH",
   "desc": "HAUL: GET OUT WITH 100 SALVAGE WITHOUT BEING HIT",
   "pay": 400,
   "goal": "unhurt",
   "n": 100,
   "why": "A rig that comes home whole costs Nine nothing to mend."
  },
  {
   "id": "warden",
   "name": "HEAVY METAL",
   "desc": "HUNT: DOWN THE WARDEN",
   "pay": 400,
   "goal": "warden",
   "n": 1,
   "why": "A Warden's drive core keeps a purifier bay turning for a month."
  }
 ],
 "visitor": [
  {
   "id": "air",
   "name": "AIR PLANT PARTS",
   "desc": "HAUL: GET OUT WITH 200 SALVAGE",
   "pay": 200,
   "goal": "banked",
   "n": 200,
   "why": "The air-plants need filters, pumps, and copper every week."
  },
  {
   "id": "catalyst",
   "name": "CATALYST",
   "desc": "HAUL: GET OUT WITH A FULL BAG",
   "pay": 200,
   "goal": "full",
   "why": "The air-plants' catalyst comes out of old cars' exhausts, a pinch from each."
  },
  {
   "id": "rag",
   "name": "WHITE RAG",
   "desc": "HAUL: GET OUT WITH 100 SALVAGE, DOWNING NO RIGS",
   "pay": 100,
   "goal": "clean",
   "n": 100,
   "why": "To prove a run can be made without dropping another crew's link or costing a post parts it cannot spare."
  },
  {
   "id": "quiet",
   "name": "QUIET HANDS",
   "desc": "HAUL: GET OUT WITH 150 SALVAGE WITHOUT BEING HIT",
   "pay": 400,
   "goal": "unhurt",
   "n": 150,
   "why": "A rig that returns unmarked needs no parts, and the camp has none to spare."
  },
  {
   "id": "watchers",
   "name": "YELLOW WATCHERS",
   "desc": "HUNT: DOWN A SENTRY",
   "pay": 100,
   "goal": "sentries",
   "n": 1,
   "why": "The yellow watchers guard what the camp needs."
  },
  {
   "id": "two",
   "name": "TWO WATCHERS",
   "desc": "HUNT: DOWN 2 SENTRIES",
   "pay": 400,
   "goal": "sentries",
   "n": 2,
   "why": "Two watchers down opens a whole block for the camp's next launch."
  },
  {
   "id": "study",
   "name": "A HUMAN THING",
   "desc": "HAUL: GET OUT WITH A RELIC",
   "pay": 200,
   "goal": "relics",
   "n": 1,
   "why": "The camp studies every human thing it can obtain, to understand the people it lives beside."
  },
  {
   "id": "vaults",
   "name": "THE OLD VAULTS",
   "desc": "HAUL: CRACK 2 VAULTS",
   "pay": 400,
   "goal": "vaults",
   "n": 2,
   "why": "Some vaults hold what the camp's own rigs cached during the war."
  },
  {
   "id": "glean",
   "name": "GLEANING",
   "desc": "HAUL: OPEN 8 CRATES",
   "pay": 100,
   "goal": "crates",
   "n": 8,
   "why": "Visitor rigs were built to work a field row by row, and that is how the camp wants a block worked."
  },
  {
   "id": "guns",
   "name": "BEFORE THE GUNS",
   "desc": "HAUL: GET OUT WITH 150 SALVAGE WITHIN 2:00",
   "pay": 200,
   "goal": "fast",
   "n": 120,
   "min": 150,
   "why": "The camp would rather have a small load early than lose a large one late."
  },
  {
   "id": "heavy",
   "name": "THE HEAVY WATCHER",
   "desc": "HUNT: DOWN THE WARDEN",
   "pay": 400,
   "goal": "warden",
   "n": 1,
   "why": "A heavy watcher's drive core keeps Deck Seven's fans turning."
  }
 ]
};
// the two buyers on the wall channel (LORE.md, People): Hale buys for Nine, Ixil buys for the camp
const BUYERS = {
  human: { id: 'human', name: 'HALE', org: 'NINE', rigs: 'HUMAN RIGS' },
  visitor: { id: 'visitor', name: 'IXIL', org: 'THE CAMP', rigs: 'VISITOR RIGS' },
};
// gun and attachment origins, taken word for word from LORE.md (Guns and attachments)
const GUN_NOTES = {
  pistol:   "The standard Compact forearm sidearm, bolted into every surplus humanoid frame before it left the factory. Short, reliable, stamped by the hundreds of thousands for quiet-war patrols.",
  rifle:    "The quiet wars' line rifle, stamped by the tens of thousands in Compact and Union depots. Built to trade fire down depot lanes at mid range and keep cycling in dust.",
  scatter:  "A close-quarters breach gun built for factory-floor and stairwell fights in the border wars. Heavy recoil, short reach, six heavy shot per cycle.",
  smg:      "Not a weapon at all—a high-speed steel-decking riveter from Carrow's high-rise sites, its contact safety wired down so it sprays fasteners down a street.",
  bouncer:  "Carrow municipal riot-control gear, built to skip hard composite slugs around street corners and behind barricades. The city's precinct lockers were still full of them when the gates shut.",
  frag:     "A Compact squad-support launcher built to lob slow, high-explosive shells over low walls and into sandbag bunkers. Heavy enough that a rig braces hard before firing.",
  nailer:   "A framing driver from the port and rail yards, wound to sink steel spikes through hardwood and I-beam webs. Straight, flat, and built to punch clean through one frame into the next.",
  rail:     "The quiet wars' anti-rig rifle. Slow to charge and heavy on the leg servos, built to drop another machine across an open yard in two shots before it could duck behind a wall.",
  thorn:    "A light seed-injector built to drive pioneer seed into packed dirt and gravel without a rig having to kneel. Every Visitor frame starts with one on its lower rail.",
  chorus:   "A rapid-cycling hull-repair riveter from the Ember's maintenance decks, built to stitch patch plate over micrometeorite scars. High rate, sharp bite against metal plating.",
  bloom:    "A wide-bore broadcast planter built to puff six coated pioneer seeds at once across broken rock. The hard seed hulls skip off flat stone before settling.",
  swarm:    "A fine-bore root-aerator and nutrient injector pulled from the ship's hydroponics bays, its depth stop ground off so its needles fly fast and straight through thin casing.",
  echo:     "A long-arm sealant and splice launcher from the Ember's cargo trusses, built to bank a patch plug off a girder into a joint a straight line could not reach.",
  pod:      "A heavy pioneer-pod launcher built to lob a whole soil-binder cluster from a ridge onto a crater floor. Slow in the air, wide when it bursts.",
  spear:    "A focused cutting laser from the Ember's shipwright bays, built to slice structural ribs clean through in vacuum. It hums instead of banging and leaves no brass on the asphalt.",
  greeting: "A heavy thermal beam built to section damaged deck bulkheads from a safe distance. Slow to cycle and heavy on a rig's lift fans, made to part thick plate from across a street.",
  seal_carbine: "Heavy twin-bolt repeater stripped off a downed Seal Warden. Never packed into city crates; built to chew through rig armor down long quarantine lanes.",
};
const MOD_NOTES = {
  shred_tip:    "Hardened tungsten-carbide tips and riveter collars stripped from Compact yard depots and steel-site guns.",
  siphon_tap:   "A hull-repair feed line spliced onto a weapon collar, the kind of hasty field refit east-wall mechanics ran through the war.",
  bank_choke:   "An angled steel muzzle collar pulled off Carrow's old riot-control ricochet guns to skip rounds off brick and concrete.",
  bore_rail:    "A high-voltage magnetic sleeve salvaged from yard nail drivers, wound to accelerate slugs faster through a frame.",
  long_barrel:  "An extended rifled shroud or emitter sleeve taken off long-lane depot rigs; reaches farther and tightens a pattern at the cost of front weight.",
  drum_mag:     "An oversized drum feed or paired capacitor pack strapped under the receiver; holds half again as many rounds and takes longer to top up.",
  quick_feed:   "A spring-loaded strip feed and fast-swap latch pulled off Carrow's security-depot arms.",
  hair_trigger: "A pioneer-seeder timing valve wired into a weapon's feed to cycle faster, trading a tight pattern for volume.",
  gyro_mount:   "A stabilized gimbal off a hovering Visitor planter, built to hold a tool level over uneven ground while moving.",
  heavy_charge: "Over-packed propellant casings or over-driven emitter cells pressed on a strip-bay bench—harder hits, shorter bursts, sharper kick.",
};
// the bots who appear in the lore fly for their own side (the rest pick either)
const LORE_SIDES = { Kade: 'human', Juno: 'human', Ixil: 'visitor', Thessa: 'visitor', Hesh: 'visitor' };
// longer documents (LORE.md, Documents), unlocked in the archive when you complete their relic set (plus north mast logbook at 24 relics)
const DOCUMENTS = [
  {
    id: 'exit-nine-card',
    set: 'HOME',
    side: 'human',
    title: 'Exit Nine card for new arrivals',
    note: '',
    body: [
      'WELCOME TO EXIT NINE',
      "On the Night of Two Suns, the ship arrived with its fire turned toward us, and the cities burned. We call them the Visitors because we never learned what they call themselves. Their ship was crippled that night. It still crosses the sky, empty: you can watch it at dusk. What was left of them came down beneath the east wall, and Nine's rigs held them there.",
      'If you go to work on the wall: you will hear them on the wall channel. Do not answer.',
      'Do not enter the cities. The dust will kill you. The Seal will kill you sooner. Do not drink from the ground. Drink from the purifiers. The purifiers run because operators bring back parts.',
      'You will hear many stories. Keep this one: we did not start it.',
    ],
  },
  {
    id: 'visitor-child',
    set: 'HOME',
    side: 'visitor',
    title: 'What every Visitor child is told',
    note: '',
    body: [
      "Those who raised you were born on the Ember. You were born on the shore, and you cannot breathe it. We made our home dark, and we left it. We crossed nine hundred years to reach the shore. We told them who we were. Their fire reached us an hour before we arrived. When the Ember's air failed, we came down beside their dead city, because they would not come there. There are fewer of us each year. The air-plants are old, and we seal another room. We fought them for twelve years with machines, and never saw one. Now they live along the same wall, and still we have not. We go into their city for what we need. They go in for the same. That is all that stands between us.",
    ],
  },
  {
    id: 'decoded-transmission',
    set: 'SIGNALS',
    side: 'human',
    title: 'Decoded transmission, classified',
    note: 'a printout from a bank vault, stamped and initialed',
    body: [
      'WE ARE TWELVE THOUSAND PEOPLE. WE HAVE NO WEAPONS. WE MUST SLOW DOWN, AND WHILE WE DO, OUR FIRE WILL POINT AT YOU. WE ARE SORRY. WE WILL TURN IT AWAY FROM YOUR CITIES AS SOON AS WE CAN.',
      'Assessment: consistent with a genuine message. Equally consistent with deception. Do not release.',
      '(In another hand, initialed:) I believe it is true. Do not release.',
    ],
  },
  {
    id: 'the-count',
    set: 'SIGNALS',
    side: 'visitor',
    title: 'The count',
    note: 'a cord hanging in the open on Deck One with every other decision, in knot-forms no one has taught the children to read',
    body: [
      'The long way: eleven more years, and our fire never turned on them. The count says three thousand of us do not see the ground. The short way: one year, and our fire on them at the end. We tell them first, and we ask. Of those old enough: for the short way, five thousand two hundred. For the long way, three thousand and some. We told them. We did not wait to hear what they would say.',
    ],
  },
  {
    id: 'junos-log',
    set: 'THE SEA',
    side: 'human',
    title: "Juno's log",
    note: '',
    body: [
      'The Visitor rig by the river again. It did not fire. It hung low over the water and watched the far bank, where the pale flowers grow. It stayed there a long time.',
      'Next launch, a Visitor rig shot me down by the overpass. Perhaps it was not the same one. I cannot tell them apart.',
      'Later: found a Visitor wreck in the ruins with a strip of their thread-writing tied to it. Someone on the east run read it to me over the channel, one knot at a time, while I held it. They did not ask why. It is my call sign. It sits beside theirs.',
    ],
  },
  {
    id: 'thessas-log',
    set: 'THE SEA',
    side: 'visitor',
    title: "Thessa's log",
    note: '',
    body: [
      "Deck Seven's air is thinner than last cycle, and I am on the wall three shifts in four. Three more of us could not breathe it. The air-plant needs filters and copper. The city holds both.",
      'Today a human rig passed me in the ruins carrying a music box. It halted and looked at me. I did not fire. It did not fire. Then a third rig came round the corner and we all fired.',
      'The human rig still held the music box when it fell. I went back and looked.',
    ],
  },
  {
    id: 'last-broadcast',
    set: 'THE NIGHT',
    side: 'human',
    title: 'Last broadcast, WKRL 88.1, the Night of Two Suns',
    note: '',
    body: [
      '—on every band now. They are saying launches. They are saying it is not a drill. They are saying—they do not know whose. If you can hear my voice, get below ground. Get below ground now. We are getting word from the— [static]',
    ],
  },
  {
    id: 'council-memo',
    set: 'THE NIGHT',
    side: 'human',
    title: 'Council memo, sealed',
    note: '',
    body: [
      'To the Council of Exit Nine. Not for posting.',
      'The launch records from the Ridgeline site have been decrypted and filed. They do not agree with the school text.',
      'This office recommends the file remain sealed until Purifier 4 returns to full capacity, and be reviewed then.',
      'Read and sealed. Pell, for the Council.',
    ],
  },
  {
    id: 'ixils-testimony',
    set: 'THE NIGHT',
    side: 'visitor',
    title: "Ixil's testimony",
    note: '',
    body: [
      'I was on watch when it came. We had listened to them for thirty years, and spoken to them for one. That night every voice on their radio was afraid, and then they ceased, one city at a time.',
      'Then a light, and the ship stood open in a hundred places.',
      'People ask me what the humans are like. I have heard ten thousand of their songs. I have never met one. I have met only their fire.',
    ],
  },
  {
    id: 'maintenance-notice',
    set: 'THE CITY',
    side: 'seal',
    title: 'Maintenance notice',
    note: 'stenciled inside every lift on the wall',
    body: [
      'CARROW CITY CONTAINMENT. CIVIL DEFENSE. WALL DEFENSES STAND DOWN FOR SCHEDULED MAINTENANCE, ONE SECTION AT A TIME. MAINTENANCE LIFTS RUN DURING STAND-DOWN ONLY. CLEAR THE SECTOR BEFORE DEFENSES RESUME. LOOTING IS A CRIME UNDER THE EMERGENCY ACT. SECURITY UNITS WILL RESPOND.',
    ],
  },
  {
    id: 'schedule-change',
    set: 'THE CITY',
    side: 'seal',
    title: 'Schedule change',
    note: 'on a newer card beneath the notice, in one lift out of many, dated the eleventh year after the Night',
    body: [
      'STAND-DOWN REDUCED TO THREE MINUTES. SECURITY UNITS TO PROTECT DEPOSIT VAULTS FIRST. AUTHORIZED: RELAY MAST, NORTH WALL.',
    ],
  },
  {
    id: 'exit-four-note',
    set: 'THE ROAD',
    side: 'human',
    title: 'Exit Four field note, second year',
    note: '',
    body: [
      'Their craft came down past the mill at dawn, sounding something like a siren. We had seen what the last one did to the cities. We did not wait to ask what this one wanted.',
    ],
  },
  {
    id: 'landing-party',
    set: 'THE ROAD',
    side: 'visitor',
    title: 'The landing party',
    note: '',
    body: [
      'Six of us went down in the second year, in a cargo lander fitted with seats and air. We sounded the greeting ahead of us, as loud as the horn would carry. We heard it reach the ground.',
      'Then we heard nothing. Six lamps hang for them in the corridor.',
    ],
  },
  {
    id: 'war-order-fifth',
    set: 'THE WAR',
    side: 'human',
    title: 'War order, Exit Nine, fifth year',
    note: '',
    body: [
      'ALL OPERATORS. VISITOR MACHINES CLEARING GROUND IN THE EAST VALLEY AGAIN. BURN THE FIELDS. DO NOT LET THEM DIG IN.',
    ],
  },
  {
    id: 'council-minutes-ninth',
    set: 'THE WAR',
    side: 'human',
    title: 'Council minutes, Exit Nine, ninth year',
    note: 'a carbon copy, not posted',
    body: [
      'Item 4. Request from Exit Seven: one purifier unit on loan following the east-valley raid on their machine house.',
      'Motion to send Purifier 4. Against: 5. For: 4. Motion fails.',
      "Note for the board: Seven's water house was destroyed by Visitor rigs. Post notice to all crews.",
    ],
  },
  {
    id: 'field-log-ninth',
    set: 'THE WAR',
    side: 'visitor',
    title: 'Field log, ninth year',
    note: '',
    body: [
      "We broke the machine yard at the seventh exit. Four large machines under a roof, built from the city's parts, guarded day and night. No rigs have come out of it since. We still do not know what it made.",
    ],
  },
  {
    id: 'kades-report',
    set: 'THE SKY',
    side: 'human',
    title: 'Field report: Visitor wreck, the yard (Kade)',
    note: '',
    body: [
      'A cargo pod. Came down with the debris on the Night and buried itself in the yard. Opened the belly. No weapons, no mounts, no racks for any. Hundreds of sealed cells, each sized to hold something about the measure of a seed.',
      'Every cell stood open. Empty. Whatever was inside is out.',
      'Assessment: it was not built for war. I do not know what it was built for.',
    ],
  },
  {
    id: 'field-log-fifth',
    set: 'THE SKY',
    side: 'visitor',
    title: 'Field log, fifth year',
    note: '',
    body: [
      'The humans burned the first fields again. Three seasons of planting gone. We will sow again, higher up. We are fitting the cutters to keep their machines off the fields.',
    ],
  },
  {
    id: 'mast-logbook',
    set: null,
    minRelics: 24,
    side: 'human',
    title: 'North mast logbook, extracts',
    note: 'on the high shelf beside the board, in one steady hand',
    body: [
      'NIGHT +14. Inside phone at West Gate rang six times. Act forbids manual lift release during core containment. Logged, unanswered.',
      'NIGHT +29. Inside phones silent since 0400. East and south crews gone. Holding the board.',
      'YEAR 11, DAY 190. Stand-down cut from 60m to 3m, vaults prioritized. Entered with relay override. Ines asked so Carrow would last for the child. Keyed it in. —O.',
    ],
  },
  {
    id: "shed-board",
    set: "THE WAR",
    side: "human",
    title: "The shed board, ninth year (Dov)",
    note: "copied off the purifier shed, clipped to a carbon of the minutes",
    body: [
      "Four units. Unit 4 at half. 1,040 heads. Today: 3.1 liters a head.",
      "Lend one to Seven: 2.2 a head through the summer. A child under five needs 2.5.",
      "I voted no. I would again. Nobody has asked me to show this.",
    ],
  },
  {
    id: "soil-card",
    set: "THE SKY",
    side: "human",
    title: "Soil card, east valley (Wyn)",
    note: "",
    body: [
      "Sample 14, east valley, crater rim. Lead: clean. Cadmium: clean. Ran it again. Clean.",
      "Pale flowers were cut here, years back. The stems are not in the ground I dug. Somebody carried them off and buried them deep. It was not us.",
      "I am from Seven and I draw water last. I am telling the council this ground is good.",
    ],
  },
  {
    id: "landing-day-play",
    set: "THE ROAD",
    side: "human",
    title: "Landing Day play, last page (Amos)",
    note: "a school script, typed, with pencil in the margin",
    body: [
      "(The HORN sounds from behind the depot. The CHILDREN OF FOUR stand at the mill.)",
      "FIRST CHILD: We did not wait to ask.",
      "(The horn stops. Hold the silence. Count twenty.)",
      "In pencil, the twenty crossed out: thirty. Then: forty. Then: as long as they will stand it.",
    ],
  },
  {
    id: "midwifes-book",
    set: null,
    minRelics: 24,
    side: "human",
    title: "Midwife's book, Exit Nine (Nell)",
    note: "kept by the midwife, not by the council",
    body: [
      "Year 2. Born living, 31. Still, 9. Three of the nine were carried on the wall. I have told the council to bring them home sooner.",
      "Year 5. Born living, 22. Still, 6. And one that is not ours: the north mast, by truck and gallery, in a borrowed suit. Living. The council does not count it. I do.",
      "Year 23. Born living, 11. Still, 5.",
    ],
  },
  {
    id: "small-knot",
    set: "SIGNALS",
    side: "visitor",
    title: "The small knot (Yeth)",
    note: "tied beside the count, where anyone may draw it through",
    body: [
      "I voted for the long way. Eleven more years, and three thousand of us who would not see the ground. I was willing to be one of the three thousand.",
      "I am here, and eleven thousand are not.",
      "Tavi asks me to speak fewer things. This is one thing. I will not speak fewer than one.",
    ],
  },
  {
    id: "what-ili-asked",
    set: "THE SKY",
    side: "visitor",
    title: "What Ili asked",
    note: "a cord kept by a row on Deck Four",
    body: [
      "The small one asked why the light that crosses is called the Ember when it is not burning. We said it was our home. The small one said: then why is no one in it.",
      "The small one asked why we do not look up. We said the sky has no rail. The small one said: you do not need a rail to look.",
      "The small one has a name for the creek. We asked what it is. The small one said it is not for the count.",
    ],
  },
  {
    id: "school-exercise-book",
    set: "THE ROAD",
    side: "human",
    title: "School exercise book, Exit Nine",
    note: "a child's penciled margin note beside the printed school text",
    body: [
      "Text: On the Night of Two Suns, the Visitors burned the cities and came down to take the hills. At Exit Four we drove them back.",
      "Pencil, in a child's hand: If there are thousands of them behind the east wall, why did the truck from Twelve say they only buy enough oil for four crawlers? Amos saw me write this and did not rub it out.",
    ],
  },
  {
    id: "cookhouse-tally",
    set: "THE SHIFT",
    side: "human",
    title: "Cookhouse tally, Exit Nine (unsigned)",
    note: "kept behind the cookhouse door",
    body: [
      "Tuesday. Forty-two kilos dried beans, soaked in second-draw from Unit 2. Grit heavy again—soil crew says the new bed is cleaner, but the wash water isn't.",
      "Birth room took six liters boiled before dawn. Nell says the girl from the west wall came home a month too late and the council clerk already asked for her name. Nell told him to come ask in the birth room if he wanted it. He didn't.",
      "Seven's rows drew last at 1800. Three buckets short. We stretched the pot with rain.",
    ],
  },
  {
    id: "cold-store-log",
    set: "THE SHIFT",
    side: "visitor",
    title: "Cold store log, Deck Four",
    note: "knotted by a tender who has never held a link",
    body: [
      "Compressor two draws hot again. We sealed Cabin Eleven to give it the amp-load. The row from Eleven moved to the corridor rails without argument.",
      "The human beans from the north crate fermented clean in Vat Three. Tavi says not to tie the source into the open count. I tied north crate anyway. The vat does not care what we call it, and neither does the cold store.",
    ],
  },
  {
    id: "relay-anomaly-note",
    set: "THE CITY",
    side: "seal",
    title: "Relay anomaly note, Post 19",
    note: "clipped to a maintenance log, Year 22",
    body: [
      "Logged WARDEN-07 outside Bank 3 at 01:40 into stand-down. No alarm tripped. No rig in the block. It stood facing the north lift door for forty seconds, then walked back inside and shut the gate behind it.",
      "Checked the Exit Four autopilot wreck on the same feed. It was carrying a human boot. Just one. Do not put this on the channel.",
    ],
  },
];
const docsForSet = setName => DOCUMENTS.filter(d => d.set === setName);
// contracts (see Contracts in LORE.md): longer work for one person, about one thing in one place in Carrow. Each is a
// chain of steps taken from the board like a bounty; side: who posts it ('both': the north mast's own); from: the
// archive count it opens at; repeat: it can be taken again once done. A step's goal is how it is done (scan: RECORD,
// fetch: RETRIEVE, hold: HOLD, leave: DELIVER, escort: GUARD), at: where (kind: which sentry), cargo: what is carried,
// n: seconds or times (t: a hold's seconds at each place); brief: the line at launch; after:
// the lines once it's done and you're out. choice: who gets what a finished contract brought out
const CONTRACTS = [
 { id: 'exit4', name: 'EXIT FOUR', giver: 'HALE', side: 'human', from: 4, steps: [
  { id: 'exit4_1', name: 'THE DEAD RADIO', desc: 'RECORD: 8 SECONDS OF FOOTAGE OF THE EXIT FOUR RIG IN THE SOUTH RUN', pay: 200, goal: 'scan', at: 'ghost', n: 8,
    why: 'Hale has asked every post on the wall to tell him if they see a rig from Exit Four, and he pays for proof that it walks.',
    brief: 'HALE: SOUTH RUN. A RIG WITH EXIT FOUR ON ITS PLATE. DON\'T SHOOT IT. WATCH IT.',
    after: ['LOG: THE EXIT FOUR RIG WALKED THE SOUTH RUN ALL WINDOW. IT NEVER RAISED ITS ARM.', 'HALE: IT\'S REAL, THEN. I HOPED SOMEONE WOULD TELL ME I WAS WRONG.'] },
  { id: 'exit4_2', name: 'THE RECORDER', desc: 'RETRIEVE: THE EXIT FOUR RIG\'S RECORDER (5 SECONDS BESIDE IT) AND GET IT OUT', pay: 400, goal: 'fetch', at: 'ghost', cargo: 'recorder', n: 5,
    why: 'Every war rig logged its orders. Hale wants to know who has given this one orders since Exit Four went quiet.',
    brief: 'HALE: IT KEEPS A RECORDER UNDER THE PLATE. BRING IT TO ME. ONLY ME.',
    after: ['LOG: THE RECORDER IS ON THE BENCH. BEA WON\'T TOUCH IT. NINE AND PELL BOTH ASKED.'],
    choice: { ask: 'WHO GETS THE RECORDER?', opts: [
      { id: 'hale', name: 'HALE', desc: 'HALE READS IT ON AIR: +60 STANDING WITH NINE', standing: { human: 60 }, after: ['LOG: HALE READ THE RECORDER ON AIR. POSITION FIXES. NO ORDERS. NO NAME.'] },
      { id: 'pell', name: 'PELL', desc: 'THE COUNCIL PAYS 400 MORE SALVAGE, AND SEALS IT', salvage: 400, after: ['LOG: THE COUNCIL\'S RUNNER TOOK THE RECORDER IN A SEALED BAG. NO RECEIPT.', 'HALE: YOU SOLD IT TO PELL. FAIR. SHE PAYS BETTER. I WON\'T ASK AGAIN.'] },
    ] } },
 ] },
 { id: 'carrow', name: 'CARROW SAVINGS', giver: 'HALE', side: 'human', from: 0, repeat: true, steps: [
  { id: 'carrow', name: 'CACHE MANIFEST', desc: 'RETRIEVE: CARROW SAVINGS\' CACHE MANIFEST (CRACK THE VAULT) AND GET IT OUT', pay: 400, goal: 'fetch', at: 'vault', cargo: 'manifest',
    why: 'The war cached Nine\'s spares in Carrow\'s banks, and the manifest says which bank holds what.',
    brief: 'HALE: CARROW SAVINGS. THE CAMP WANTS THAT MANIFEST TOO. BE FIRST.',
    after: ['LOG: THE MANIFEST IS TWO LISTS ON ONE PAGE. OURS IN INK. THE CAMP\'S IN KNOTS.'] },
 ] },
 { id: 'haul', name: 'THE HAULER', giver: 'HALE', side: 'human', from: 0, repeat: true, steps: [
  { id: 'haul', name: 'SEE IT THROUGH', desc: 'GUARD: THE HAULER FOR 30 SECONDS WHILE THE SEAL COMES FOR IT', pay: 200, goal: 'escort', at: 'hauler', n: 30,
    why: 'The birth room at Nine\'s north bay runs on the water the truck carries. Hale pays to see the copper cart through as well: a road safe for one is safe for both.',
    brief: 'OREN: THE HAULER\'S ON THE ROAD, AND THE SEAL CAN HEAR IT. STAY BY IT.',
    after: ['LOG: THE SEAL CAME FOR THE HAULER. A RIG STOOD BY IT. NOBODY SAID WHY.'] },
 ] },
 { id: 'pump', name: 'PURIFIER 4', giver: 'HALE', side: 'human', from: 0, repeat: true, shared: { need: 8, done: 'LOG: PURIFIER 4 RAN TODAY. WYN TESTED THE WATER TWICE.' }, steps: [
  { id: 'pump', name: 'IMPELLER', desc: 'RETRIEVE: A PUMP IMPELLER FROM THE RUINS\' PUMP HOUSES', pay: 200, goal: 'fetch', at: 'pumps', cargo: 'impeller',
    why: 'Dov\'s shed can true a bent impeller, but not fast enough. Purifier 4 has been down since spring.',
    brief: 'HALE: PURIFIER 4 NEEDS IMPELLERS. THE RUINS\' PUMP HOUSES STILL HAVE SOME.',
    after: ['LOG: AN IMPELLER WENT OUT ON THE TRUCK. DOV SIGNED FOR IT WITHOUT LOOKING UP.'] },
 ] },
 { id: 'carrow_v', name: 'CARROW SAVINGS', giver: 'IXIL', side: 'visitor', from: 0, repeat: true, steps: [
  { id: 'carrow_v', name: 'CACHE MANIFEST', desc: 'RETRIEVE: CARROW SAVINGS\' CACHE MANIFEST (CRACK THE VAULT) AND GET IT OUT', pay: 400, goal: 'fetch', at: 'vault', cargo: 'manifest',
    why: 'The camp\'s rigs cached air-plant parts in Carrow\'s banks in the war\'s last years, and the manifest is the only list of where.',
    brief: 'IXIL: THE BANK THEY CALL CARROW SAVINGS. NINE HAS POSTED IT AS WELL. BE QUICK.',
    after: ['LOG: THE MANIFEST IS TWO LISTS ON ONE PAGE. OURS IN CORD-COUNT. NINE\'S IN INK.'] },
 ] },
 { id: 'haul_v', name: 'THE HAULER', giver: 'IXIL', side: 'visitor', from: 0, repeat: true, steps: [
  { id: 'haul_v', name: 'SEE IT THROUGH', desc: 'GUARD: THE HAULER FOR 30 SECONDS WHILE THE SEAL COMES FOR IT', pay: 200, goal: 'escort', at: 'hauler', n: 30,
    why: 'The cold store\'s copper crosses Carrow in that cart. Ixil pays to see Nine\'s truck through as well: a thing given is a thing used.',
    brief: 'OREN: THE HAULER\'S ON THE ROAD, AND THE SEAL CAN HEAR IT. STAY BY IT.',
    after: ['LOG: THE SEAL CAME FOR THE HAULER. A RIG STOOD BY IT. NOBODY SAID WHY.'] },
 ] },
 { id: 'fans', name: 'DECK FOUR\'S FANS', giver: 'IXIL', side: 'visitor', from: 0, repeat: true, shared: { need: 8, done: 'LOG: DECK FOUR\'S FANS ARE ALL TURNING. ILI COUNTED THEM ALOUD.' }, steps: [
  { id: 'fans', name: 'FAN MOTOR', desc: 'RETRIEVE: A FAN MOTOR FROM THE YARD\'S MOTOR SHEDS', pay: 200, goal: 'fetch', at: 'sheds', cargo: 'motor',
    why: 'Deck Four took in Deck Seven\'s people. Its fans run day and night, and wear out.',
    brief: 'IXIL: DECK FOUR\'S FANS ARE WEARING OUT. THE MOTOR SHEDS IN THE YARD HAVE MORE.',
    after: ['LOG: A FAN MOTOR WENT UP THE HILL. HESH CARRIED IT UP THE RAIL ALONE.'] },
 ] },
 { id: 'watch', name: 'THE HEAVY WATCHER\'S WALK', giver: 'IXIL', side: 'visitor', from: 8, repeat: true, steps: [
  { id: 'watch', name: 'WATCH IT', desc: 'RECORD: THE WARDEN\'S PATROL, 20 SECONDS IN SIGHT WITHOUT TAKING A HIT', pay: 400, goal: 'scan', at: 'warden', n: 20, unhurt: true, r: 400, keep: 360,   // (r and keep: from just out of its sight, WARDEN.sight 340, to the screen's edge)
    why: 'The camp\'s oldest pilots swear the Warden walks a different way every stand-down. Ixil wants it watched, not downed.',
    brief: 'IXIL: WATCH IT FROM OUT OF ITS SIGHT. DO NOT FIRE. WE WANT TO SEE WHERE IT GOES.',
    after: ['LOG: THE WARDEN WALKED A NEW WAY AFTER WE WATCHED IT. IT MAY HAVE BEEN DUE TO.'] },
 ] },
 { id: 'cord', name: 'THE CORD', giver: 'THESSA', side: 'visitor', from: 8, steps: [
  { id: 'cord', name: 'THE SECOND KNOT', desc: 'DELIVER: THESSA\'S CORD TO THE OLD FRAME AND TIE IT (4 SECONDS), DOWNING NO RIGS', pay: 100, goal: 'leave', at: 'wreck', cargo: 'cord', n: 4, clean: true, rep: 80,
    why: 'Thessa has stopped firing by the river. She wants a second knot tied beside the first, on the frame of the pilot it names.',
    brief: 'IXIL: THESSA ASKS A FAVOR, NOT A JOB. CARRY HER CORD. FIRE AT NO ONE.',
    after: ['LOG: THESSA\'S CORD IS TIED ON THE OLD FRAME. A SECOND KNOT, BESIDE THE FIRST.'] },
 ] },
 { id: 'cut', name: 'THE CUT', giver: 'OREN', side: 'both', from: 16, steps: [
  { id: 'cut_1', name: 'ONE ROOM', desc: 'HOLD: A RELAY ROOM FOR 6 SECONDS, TAPPING WHAT IT SAYS', pay: 200, goal: 'hold', at: 'relay', n: 1,
    why: 'Oren will not say what he wants from the relay rooms. He pays out of his own share.',
    brief: 'OREN: THERE ARE THREE RELAY ROOMS IN CARROW. STAND IN ONE. TELL ME WHAT IT SAYS.',
    after: ['LOG: THE RELAY READ BACK THE MAST\'S OWN CALL SIGN. OREN TURNED THE BOARD OFF.'] },
  { id: 'cut_2', name: 'ALL THREE', desc: 'HOLD: ALL THREE RELAY ROOMS IN ONE RUN, 6 SECONDS EACH', pay: 400, goal: 'hold', at: 'relay', n: 3,
    why: 'The relay rooms answer one at a time, and Oren wants the whole of what they say.',
    brief: 'OREN: ALL THREE. IN ONE WINDOW. THEY\'LL ALL SEE YOU. I\'M SORRY.',
    after: ['LOG: ALL THREE RELAYS READ BACK ONE ORDER: WINDOW THREE MINUTES. NO NAME ON IT.', 'LOG: OREN ASKED WHAT THE RELAYS SAID. HE ALREADY KNEW. HE ASKED ANYWAY.'] },
 ] },
 { id: 'thread', name: 'THE ONE THREAD', giver: 'KADE', side: 'both', from: 24, steps: [
  { id: 'thread', name: 'THE EAST DOOR', desc: 'DELIVER: KADE\'S THREAD TO THE CRATE AT THE EAST DOOR (3 SECONDS)', pay: 200, goal: 'leave', at: 'crate', cargo: 'thread', n: 3,
    why: 'Kade asked an east run crew how a person says I\'ll tie it for a cord that was burned, and was told a correction is a second knot. He cannot tie. He can carry.',
    brief: 'BEA: KADE LEFT THIS ON THE BENCH. ONE THREAD. FOR THE CRATE BY THE EAST DOOR.',
    after: ['LOG: KADE\'S THREAD IS IN THE CRATE AT THE EAST DOOR. HE DID NOT ASK AGAIN.'] },
 ] },
 { id: 'sealguns', name: 'THE SEAL\'S GUNS', giver: 'HALE', side: 'human', from: 2, repeat: true, steps: [
  { id: 'lancer', name: 'THE LONG SHOT', desc: 'RECORD: 10 SECONDS OF A SEAL LANCER AT WORK', pay: 200, goal: 'scan', at: 'sentry', kind: 'lancer', n: 10,
    why: 'Nine\'s wall gunners have never had a clear look at how a lancer winds up its shot, and Hale pays for footage they can learn from.',
    brief: 'HALE: FIND A LANCER. LET IT SEE YOU. KEEP THE CAMERA ON IT.',
    after: ['LOG: THE GUNNERS WATCHED THE LANCER FOOTAGE FOUR TIMES. NOBODY SPOKE.'] },
 ] },
 { id: 'pack', name: 'THE PACK', giver: 'IXIL', side: 'visitor', from: 2, repeat: true, steps: [
  { id: 'hounds', name: 'HOW THEY TURN', desc: 'RECORD: 10 SECONDS OF A SEAL HOUND AT THE HUNT', pay: 200, goal: 'scan', at: 'sentry', kind: 'hound', n: 10,
    why: 'The camp\'s pilots learned to read a field row by row, and Ixil wants the way the hounds close in written down the same way.',
    brief: 'IXIL: THE HOUNDS RUN IN PACKS. FILM HOW THEY TURN. DO NOT LET THEM CLOSE.',
    after: ['LOG: ILI DREW THE HOUND PACK\'S TURNS IN CORD. THEY TURN LIKE A ROW.'] },
 ] },
 { id: 'face', name: 'THE OTHER RIG', giver: 'OREN', side: 'both', from: 12, repeat: true, steps: [
  { id: 'face', name: 'IN FRAME', desc: 'RECORD: 6 SECONDS OF A RIG OF THE OTHER PEOPLE', pay: 400, goal: 'scan', at: 'rig', n: 6,
    why: 'Neither people has looked the other in the face. Oren pays for footage of the other side\'s rigs, and says it is for the gun board.',
    brief: 'OREN: FIND ONE OF THEIR RIGS. KEEP IT IN FRAME. FIRING IS YOUR BUSINESS.',
    after: ['LOG: OREN WATCHED THE FOOTAGE ALONE. HE SAID IT WAS FOR THE GUN BOARD.'] },
 ] },
 { id: 'meters', name: 'THE WATER TABLE', giver: 'HALE', side: 'human', from: 4, repeat: true, steps: [
  { id: 'meters', name: 'METER READINGS', desc: 'HOLD: 2 PUMP HOUSES FOR 8 SECONDS EACH, READING THEIR METERS', pay: 200, goal: 'hold', at: 'pumps', n: 2, t: 8,
    why: 'Nine digs its wells by guesswork. The pump house meters in the ruins still read the water table, and Hale wants the numbers.',
    brief: 'HALE: TWO PUMP HOUSES. STAND BY THE METERS TILL THEY SETTLE. THE CITY WILL HEAR.',
    after: ['LOG: WYN MARKED TWO NEW WELL SITES FROM THE METER READINGS.'] },
 ] },
 { id: 'survey', name: 'THE SHED SURVEY', giver: 'IXIL', side: 'visitor', from: 4, repeat: true, steps: [
  { id: 'survey', name: 'WHAT STILL TURNS', desc: 'HOLD: 2 MOTOR SHEDS FOR 8 SECONDS EACH, COUNTING WHAT STILL RUNS', pay: 200, goal: 'hold', at: 'sheds', n: 2, t: 8,
    why: 'Deck Four\'s fans wear out faster than the yard gives up motors. Ixil wants to know which sheds still have power to spare.',
    brief: 'IXIL: TWO MOTOR SHEDS. STAND AND COUNT WHAT STILL TURNS. THEY WILL HEAR YOU.',
    after: ['LOG: TWO SHEDS IN THE YARD STILL HAVE POWER. ILI COUNTED THE TURNS.'] },
 ] },
 { id: 'loop', name: 'THE LONG LOOP', giver: 'OREN', side: 'both', from: 16, repeat: true, steps: [
  { id: 'loop', name: 'ALL OF IT', desc: 'HOLD: ONE RELAY ROOM FOR 15 SECONDS, TAPPING ITS WHOLE LOOP', pay: 400, goal: 'hold', at: 'relay', n: 1, t: 15,
    why: 'One relay room repeats a message on a long loop. Oren wants all of it, start to end, in one sitting.',
    brief: 'OREN: ONE ROOM, ALL OF IT. FIFTEEN SECONDS. THE WHOLE CITY WILL SEE YOU.',
    after: ['LOG: OREN PLAYED THE LONG LOOP BACK TWICE. THEN HE ERASED IT.'] },
 ] },
 { id: 'filter', name: 'CLEAN WATER', giver: 'HALE', side: 'human', from: 6, repeat: true, steps: [
  { id: 'filter', name: 'AT THE SOURCE', desc: 'DELIVER: A FILTER CARTRIDGE TO A PUMP HOUSE AND FIT IT (5 SECONDS)', pay: 200, goal: 'leave', at: 'pumps', cargo: 'filter', n: 5,
    why: 'The pump houses in the ruins feed the north bay line. A fresh filter at the source saves Purifier 4 a week of work.',
    brief: 'HALE: TAKE THE CARTRIDGE IN. FIT IT AT ANY PUMP HOUSE. IT RATTLES. THEY\'LL HEAR.',
    after: ['LOG: THE NORTH BAY LINE RAN CLEARER TODAY. WYN TESTED IT ONCE.'] },
 ] },
 { id: 'splice', name: 'THE YARD LINE', giver: 'IXIL', side: 'visitor', from: 6, repeat: true, steps: [
  { id: 'splice', name: 'A LIVE FEED', desc: 'DELIVER: A SPLICE KIT TO A MOTOR SHED AND WIRE IN A FEED (5 SECONDS)', pay: 200, goal: 'leave', at: 'sheds', cargo: 'splice', n: 5,
    why: 'The camp taps the yard\'s last live line for the cold store. A spliced feed at a motor shed keeps the tap alive another season.',
    brief: 'IXIL: THE SPLICE KIT GOES TO A MOTOR SHED. WIRE IT IN. WORK FAST.',
    after: ['LOG: THE COLD STORE\'S TAP HELD ALL NIGHT. ILI SLEPT.'] },
 ] },
 { id: 'repeater', name: 'THE REPEATER', giver: 'OREN', side: 'both', from: 20, repeat: true, steps: [
  { id: 'repeater', name: 'NOBODY STANDS THERE', desc: 'DELIVER: A REPEATER TO A RELAY ROOM AND WIRE IT (5 SECONDS)', pay: 200, goal: 'leave', at: 'relay', cargo: 'repeater', n: 5,
    why: 'Oren wants the relay rooms to talk to the north mast without anyone standing in them.',
    brief: 'OREN: PUT THE REPEATER IN A RELAY ROOM. THEN NOBODY HAS TO STAND THERE AGAIN.',
    after: ['LOG: THE NORTH MAST HEARS A RELAY ROOM NOW. OREN LISTENS AT NIGHT.'] },
 ] },
 { id: 'prime', name: 'A TRUE PUMP', giver: 'HALE', side: 'human', from: 10, repeat: true, steps: [
  { id: 'prime', name: 'PRIME IT', desc: 'GUARD: A PUMP HOUSE FOR 30 SECONDS WHILE ITS PUMP PRIMES', pay: 200, goal: 'escort', at: 'pumps', n: 30,
    why: 'Before Nine takes a pump house apart, Dov wants its pump run once in place, to know it is worth the carry.',
    brief: 'HALE: PRIME A PUMP HOUSE. IT\'S LOUD. THE SEAL WILL COME. KEEP IT RUNNING.',
    after: ['LOG: THE PUMP HOUSE RAN THIRTY SECONDS. DOV SAYS THAT ONE IS WORTH THE CARRY.'] },
 ] },
 { id: 'spin', name: 'UNDER LOAD', giver: 'IXIL', side: 'visitor', from: 10, repeat: true, steps: [
  { id: 'spin', name: 'SPIN IT UP', desc: 'GUARD: A MOTOR SHED FOR 30 SECONDS WHILE ITS MOTOR SPINS UP', pay: 200, goal: 'escort', at: 'sheds', n: 30,
    why: 'A motor that has stood for years may not turn. Ixil wants each one run under load before a rig risks the carry.',
    brief: 'IXIL: SPIN UP A SHED\'S MOTOR. THE SEAL HEARS EVERYTHING. KEEP THEM OFF IT.',
    after: ['LOG: THE SHED MOTOR TURNED FOR THIRTY SECONDS. DECK FOUR WANTS IT.'] },
 ] },
 { id: 'send', name: 'THE MESSAGE', giver: 'OREN', side: 'both', from: 24, repeat: true, steps: [
  { id: 'send', name: 'KEEP IT SENDING', desc: 'GUARD: A RELAY ROOM FOR 30 SECONDS WHILE OREN\'S MESSAGE GOES OUT', pay: 400, goal: 'escort', at: 'relay', n: 30,
    why: 'Oren has a message he wants sent from the relay rooms, not the mast. He will not say to whom.',
    brief: 'OREN: THE ROOM SENDS FOR THIRTY SECONDS. THE SEAL WILL HEAR IT. KEEP IT SENDING.',
    after: ['LOG: THE RELAY ROOM SENT OREN\'S MESSAGE. NO ANSWER YET.'] },
 ] },
 { id: 'knot', name: 'A NAME IN KIND', giver: 'JUNO', side: 'human', from: 12, steps: [
  { id: 'knot', name: 'THE OLD FRAME', desc: 'DELIVER: JUNO\'S CORD TO THE OLD FRAME AND TIE IT (4 SECONDS)', pay: 200, goal: 'leave', at: 'wreck', cargo: 'jcord', n: 4,
    why: 'Juno found her own name woven into a Visitor wreck. She has learned enough of the knot to answer in kind, and does not want Kade to see her rig do it.',
    brief: 'BEA: JUNO SENT THIS FROM THE WEST WALL. A NAME IS TIED IN IT. THE OLD FRAME.',
    after: ['LOG: THESSA\'S NAME IS TIED ON THE OLD FRAME NOW. A HUMAN KNOT, TIED WRONG.'] },
 ] },
 { id: 'letter', name: 'THE LETTER', giver: 'IXIL', side: 'visitor', from: 16, steps: [
  { id: 'letter_1', name: 'THE DEED LEDGER', desc: 'RETRIEVE: CARROW SAVINGS\' DEED LEDGER (CRACK THE VAULT) AND GET IT OUT', pay: 400, goal: 'fetch', at: 'vault', cargo: 'ledger',
    why: 'Ixil means to write to the families who hold the hills, and has no names to write to. Carrow Savings held the papers on every hill farm.',
    brief: 'IXIL: THE BANK KEPT THE NAMES OF WHO HOLDS THE HILLS. WE WILL USE THEM TO WRITE.',
    after: ['LOG: THE LEDGER BOUNDS EVERY HILL FARM BY A CREEK. IXIL ASKED EACH NAME TWICE.'] },
  { id: 'letter_2', name: 'IN THE CAB', desc: 'GUARD: THE HAULER FOR 30 SECONDS. IXIL\'S LETTER RIDES IN ITS CAB', pay: 200, goal: 'escort', at: 'hauler', n: 30,
    why: 'The one thing that goes from the wall to Nine every week is the truck. Ixil has had a letter to the hill families put in its cab, in the wall\'s English.',
    brief: 'IXIL: THE LETTER IS IN THE CAB. THE TRUCK TAKES IT TO NINE. IT IS PAPER ONLY.',
    after: ['LOG: NINE\'S TRUCK CAME BACK TO THE WALL EMPTY. THE LETTER WAS NOT IN THE CAB.', 'IXIL: IT IS READ, OR IT IS BURNED. THE ANSWER IS FURTHER DOWN THE CORD.'] },
 ] },
 { id: 'sky', name: 'THE SKY CAMERA', giver: 'SEF', side: 'both', from: 16, steps: [
  { id: 'sky', name: 'TURN IT UP', desc: 'HOLD: A RELAY ROOM FOR 10 SECONDS, TURNING A GUN CAMERA UP FOR SEF', pay: 200, goal: 'hold', at: 'relay', n: 1, t: 10,
    why: 'Sef has not been outside since he crossed from the east run. The relay rooms still feed the wall guns\' sky cameras, and he asked to see what they see.',
    brief: 'SEF: THE WALL GUNS STILL WATCH THE SKY. TURN ONE CAMERA UP FOR ME. A WHILE.',
    after: ['LOG: SEF WATCHED THE SKY FEED THROUGH THE GLASS. THE EMBER CROSSED IT ONCE.', 'SEF: YOU ARE NOT NEITHER. ONE OF US RAISED YOU, AND FOUR OF THEM.'] },
 ] },
 { id: 'births', name: 'THE BOOK OF BIRTHS', giver: 'NELL', side: 'human', from: 20, steps: [
  { id: 'births_1', name: 'A DRY WEEK', desc: 'GUARD: THE HAULER FOR 30 SECONDS, SO THE ROAD STAYS OPEN FOR NELL\'S TRUCK', pay: 200, goal: 'escort', at: 'hauler', n: 30,
    why: 'Nell lost two at the north bay in dry weeks this year. When the truck does not get through, the birth room boils rain.',
    brief: 'NELL: HALE SAYS YOU SEE TRUCKS THROUGH. SEE MINE THROUGH. I HAVE A GIRL DUE.',
    after: ['LOG: THE TRUCK REACHED THE NORTH BAY. NELL WROTE A NAME IN THE BOOK.'] },
  { id: 'births_2', name: 'THE BIRTH ROOM PUMP', desc: 'RETRIEVE: A PUMP IMPELLER FOR THE BIRTH ROOM, FROM THE RUINS\' PUMP HOUSES', pay: 200, goal: 'fetch', at: 'pumps', cargo: 'impeller',
    why: 'The birth room\'s pump is the oldest at the north bay, and Dov keeps it for last because it serves the fewest. Nell counts differently.',
    brief: 'NELL: DOV SAYS THE BIRTH ROOM CAN WAIT FOR AN IMPELLER. IT CAN\'T. BRING ME ONE.',
    after: ['LOG: DOV FITTED THE BIRTH ROOM\'S IMPELLER HIMSELF. NELL WATCHED HIM DO IT.', 'NELL: THE BOOK HAS ONE BIRTH THAT ISN\'T NINE\'S. FIFTH YEAR. AT YOUR MAST.'] },
 ] },
 { id: 'bench', name: 'YETH\'S BENCH', giver: 'YETH', side: 'visitor', from: 24, steps: [
  { id: 'bench_1', name: 'A MOTOR TO OPEN', desc: 'RETRIEVE: A FAN MOTOR FROM THE YARD\'S MOTOR SHEDS, FOR YETH\'S BENCH', pay: 200, goal: 'fetch', at: 'sheds', cargo: 'motor',
    why: 'Yeth\'s row is one of three that hold the craft of the air-plants. She wants a motor of her own to open in front of the children, so the craft is in more hands than three rows.',
    brief: 'IXIL: YETH WANTS A MOTOR TO OPEN IN FRONT OF THE CHILDREN. IT IS NOT FOR A FAN.',
    after: ['LOG: YETH OPENED THE MOTOR ON DECK FOUR. ILI HELD EVERY SCREW.'] },
  { id: 'bench_2', name: 'BY EAR', desc: 'GUARD: A MOTOR SHED FOR 30 SECONDS, SO DECK FOUR CAN HEAR ONE RUN', pay: 200, goal: 'escort', at: 'sheds', n: 30,
    why: 'Yeth says a motor is learned by ear. She wants one run under load on the link, so the children on Deck Four hear what a sound one sounds like.',
    brief: 'IXIL: YETH WANTS THE CHILDREN TO HEAR ONE RUN. KEEP IT RUNNING. KEEP THEM OFF.',
    after: ['LOG: DECK FOUR LISTENED TO A SHED MOTOR TURN FOR THIRTY SECONDS. ILI HUMMED IT.'] },
 ] },
 { id: 'ninth', name: 'THE NINTH NIGHT', giver: 'OREN', side: 'both', from: 28, steps: [
  { id: 'ninth_1', name: 'THE GATE PHONES', desc: 'HOLD: A RELAY ROOM FOR 10 SECONDS, READING BACK ITS GATE-PHONE LOG', pay: 200, goal: 'hold', at: 'relay', n: 1, t: 10,
    why: 'The relay rooms logged every call from Carrow\'s inside phones in the first weeks. Oren wants the ninth night read back, and will not read it himself.',
    brief: 'OREN: THE RELAYS LOGGED THE GATE PHONES. READ ME THE NINTH NIGHT. ONLY THAT.',
    after: ['LOG: THE RELAY HAS ONE CALL FOR NIGHT +9. WEST GATE. ANSWERED AT THE MAST.', 'OREN: THE BOOK SAYS UNANSWERED, EVERY NIGHT. NOT THAT ONE.'] },
  { id: 'ninth_2', name: 'ON THE HOOK', desc: 'DELIVER: THE BOARD\'S OLD HANDSET TO A RELAY ROOM AND HANG IT UP (4 SECONDS)', pay: 400, goal: 'leave', at: 'relay', cargo: 'handset', n: 4,
    why: 'Oren has kept the board\'s old handset in a drawer since the ninth night. He wants it back on the line it came from, and has not said why.',
    brief: 'OREN: TAKE IT IN. PUT IT ON THE HOOK. I WON\'T BE PICKING IT UP AGAIN.',
    after: ['OREN: A WOMAN AT THE WEST GATE ASKED ME TO SEND THE LIFT.', 'OREN: I SAID THE ACT FORBADE IT. SHE SAID ALL RIGHT. THANK YOU. AND HUNG UP.', 'LOG: OREN ATE LAST. THEN HE WASHED UP FOR EVERYONE.'] },
 ] },
];
// contract cargo: what it's called on the HUD and how many bag slots it takes (quiet: a favor carried for one
// person, not something any crew would take: it isn't shown on the other rigs' maps)
const CARGO = {
  recorder: { name: 'EXIT FOUR RECORDER', slots: 4, color: '#c8bca0' },
  manifest: { name: 'CACHE MANIFEST', slots: 1, color: '#f0e0b0' },
  impeller: { name: 'PUMP IMPELLER', slots: 2, color: '#7fc8ff' },
  motor: { name: 'FAN MOTOR', slots: 2, color: '#8ce36a' },
  cord: { name: 'THESSA\'S CORD', slots: 1, color: '#d8a0ff', quiet: true },
  thread: { name: 'KADE\'S THREAD', slots: 1, color: '#ff9a5a', quiet: true },
  filter: { name: 'FILTER CARTRIDGE', slots: 2, color: '#7fc8ff' },
  splice: { name: 'SPLICE KIT', slots: 1, color: '#8ce36a' },
  repeater: { name: 'RELAY REPEATER', slots: 2, color: '#7fe0ff' },
  ledger: { name: 'DEED LEDGER', slots: 2, color: '#e0c890' },
  jcord: { name: 'JUNO\'S CORD', slots: 1, color: '#ffc0a0', quiet: true },
  handset: { name: 'BOARD HANDSET', slots: 1, color: '#c8c8c8', quiet: true },
};
// what the city kept (LORE.md, The city: What the city kept): things left in Carrow after the Night. A few stand in
// each sector (at: the district kind they stand in); a rig that walks up to one logs it, in the line of the side it flies for
const REMNANTS = [
 { id: "shoes_in_rows", at: "plaza", name: "SHOES IN ROWS",
   human: "PAIRS OF SHOES IN A ROW, TOE TO HEEL. THERE WERE FEWER LAST YEAR.",
   visitor: "SHOES IN PAIRS, SET IN A LINE. WE COUNTED THEM. THE COUNT GOES UP." },
 { id: "a_birch_in_the_paving", at: "plaza", name: "A BIRCH IN THE PAVING",
   human: "A BIRCH HAS SPLIT THE PAVING. IT IS TALLER THAN THE RIG NOW.",
   visitor: "A TREE HAS COME UP THROUGH THE STONE. NO ONE PLANTED IT FOR ANYTHING." },
 { id: "a_dry_fountain", at: "plaza", name: "A DRY FOUNTAIN",
   human: "A DRY FOUNTAIN. THE COINS ON THE BOTTOM HAVE GONE GREEN.",
   visitor: "A BASIN MADE TO HOLD WATER WHERE ALL COULD SEE IT. METAL DISCS ON ITS FLOOR." },
 { id: "crows_on_the_lamps", at: "plaza", name: "CROWS ON THE LAMPS",
   human: "CROWS ON THE LAMP POSTS. THEY CAME IN A MINUTE BEFORE THE GATES DID.",
   visitor: "BIRDS WAIT ON THE POLES. THEY KNOW THE STAND-DOWN BETTER THAN OUR ROWS DO." },
 { id: "chairs_by_a_stage", at: "plaza", name: "CHAIRS BY A STAGE",
   human: "FOLDING CHAIRS FACING A STAGE. THE BANNER SAYS CARROW SPRING FAIR 2186.",
   visitor: "SEATS IN ROWS, ALL TURNED ONE WAY. ON THE EMBER WE SAT IN A RING." },
 { id: "luggage_in_a_lobby", at: "downtown", name: "LUGGAGE IN A LOBBY",
   human: "SUITCASES IN A ROW BY A LIFT, NAME TAGS FILLED IN, HANDLES UP.",
   visitor: "CASES IN A LINE BY A LIFT DOOR, PACKED TO BE CARRIED. WE PACKED LIKE THAT." },
 { id: "a_kitchen_radio", at: "downtown", name: "A KITCHEN RADIO",
   human: "A KITCHEN RADIO ON A SILL, DIAL AT WKRL 88.1. THE BATTERY DIED ON IT.",
   visitor: "A RECEIVER SET TO 88.1. IXIL ASKED US TO HOLD THE CAMERA ON IT." },
 { id: "chalk_on_a_door", at: "downtown", name: "CHALK ON A DOOR",
   human: "CHALK ON AN APARTMENT DOOR: FORTY-ONE DAYS IN TWO HANDS, SIX IN ONE.",
   visitor: "STROKES ON A DOOR, ONE FOR EACH DAY. A HUMAN CORD, IN CHALK." },
 { id: "cars_for_the_west_gate", at: "downtown", name: "CARS FOR THE WEST GATE",
   human: "A LANE OF STOPPED CARS, ALL POINTED AT THE WEST GATE. KEYS IN EVERY ONE.",
   visitor: "MACHINES FOR CARRYING PEOPLE, ALL POINTED ONE WAY. THAT WAY IS SHUT." },
 { id: "a_bus_stop", at: "downtown", name: "A BUS STOP",
   human: "A BUS STOP SIGN: ROUTE 9, CARROW CENTRAL TO EXIT 31. EVERY TWENTY MINUTES.",
   visitor: "A SIGN ON A POLE WITH TWO NUMBERS, 9 AND 31. NINE IS WHAT THE HUMANS CALL HOME." },
 { id: "black_mold", at: "ruins", name: "BLACK MOLD",
   human: "BLACK MOLD ON EVERY WALL THAT FACES THE REACTORS. ONLY THOSE WALLS.",
   visitor: "A DARK GROWTH, ONLY ON THE WALLS THAT FACE THE REACTORS. IT LIVES ON THE DOSE." },
 { id: "flowers_in_a_crater", at: "ruins", name: "FLOWERS IN A CRATER",
   human: "PALE FLOWERS IN A CRATER, KNEE HIGH. THEY SMELL LIKE WET COINS.",
   visitor: "PIONEER STOCK IN A CRATER. NO ONE CUTS IT HERE BEFORE THE LEAVES DROP." },
 { id: "a_flooded_underpass", at: "ruins", name: "A FLOODED UNDERPASS",
   human: "A FLOODED UNDERPASS, CLEAR TO THE BOTTOM. A BUS SITS IN IT WITH ITS DOORS OPEN.",
   visitor: "AN UNDERPASS FULL OF WATER, MORE THAN THE CAMP USES IN A YEAR. NOT A CUP USABLE." },
 { id: "drawings_in_a_classroom", at: "ruins", name: "DRAWINGS IN A CLASSROOM",
   human: "A CLASSROOM WALL OF DRAWINGS. A NEW STAR IN CRAYON, OVER EVERY HOUSE.",
   visitor: "A WALL OF CHILDREN'S PICTURES. OUR DRIVE IS IN ALL OF THEM, DRAWN AS A STAR." },
 { id: "a_fire_engine", at: "ruins", name: "A FIRE ENGINE",
   human: "A FIRE ENGINE WITH ITS HOSE COUPLED TO A HYDRANT. THE BLOCK BURNED AROUND IT.",
   visitor: "A RED MACHINE FOR PUTTING FIRE OUT. ON THE EMBER THE FIRES HAD NOWHERE TO GO." },
 { id: "a_tank_from_the_night", at: "yard", name: "A TANK FROM THE NIGHT",
   human: "AN OLIVE TANK FROM THE NIGHT, HATCH OPEN, GUN RAISED AT THE SKY.",
   visitor: "A HUMAN WAR MACHINE WITH ITS GUN RAISED TO THE SKY. THAT IS WHERE WE WERE." },
 { id: "a_fox_under_the_sandbags", at: "yard", name: "A FOX UNDER THE SANDBAGS",
   human: "A FOX DEN UNDER THE SANDBAGS. THE YELLOW ONES WALK RIGHT PAST IT.",
   visitor: "AN ANIMAL LIVES UNDER THE BUNKER. THE WATCHERS DO NOT COUNT IT AS A LOOTER." },
 { id: "notes_on_the_fence", at: "yard", name: "NOTES ON THE FENCE",
   human: "NOTES TIED TO THE FENCE, RAINED BLANK BUT ONE: MAMA, WE WENT TO THE WEST GATE.",
   visitor: "SCRAPS TIED ALONG A FENCE BY MANY HANDS. THE HUMANS TIE THINGS TOO, THEN." },
 { id: "a_field_kitchen", at: "yard", name: "A FIELD KITCHEN",
   human: "A FIELD KITCHEN FROM THE FIRST WEEKS. A LADLE IN THE POT, BOWLS IN A STACK.",
   visitor: "A PLACE TO COOK FOR MANY AT ONCE. THE CAMP COOKS LIKE THIS ON DECK FOUR." },
 { id: "a_siren_on_a_pole", at: "yard", name: "A SIREN ON A POLE",
   human: "A CIVIL-DEFENSE SIREN ON A POLE. OREN SAYS IT SOUNDED FOR THREE DAYS.",
   visitor: "A HORN ON A POLE, MADE TO BE HEARD A LONG WAY. OURS WAS CAST FOR A LANDING." },
];
// the acts of the long arc (LORE.md, Progression and the long arc: The acts): where the archive stands in the story
const ACTS = [
  { n: 'I', name: 'THE WALL', from: 0, ask: 'What happened on the Night?' },
  { n: 'II', name: 'THE MAST', from: 16, ask: 'Who cut the windows?' },
];
const actOf = relics => ACTS.reduce((a, x) => (relics >= x.from ? x : a), ACTS[0]);
const HAULER_DOWN = 'LOG: SOMEONE DOWNED THE HAULER ON THE ROAD. BOTH BUYERS ASKED WHO.';

export { REMNANTS, ACTS, actOf, RELIC_NOTES, GUN_NOTES, MOD_NOTES, BOUNTIES, CONTRACTS, CARGO, HAULER_DOWN, BUYERS, LORE_SIDES, DOCUMENTS, docsForSet };
