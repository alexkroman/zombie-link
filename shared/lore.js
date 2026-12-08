// What the game says about its world, taken word for word from LORE.md (the source: change it there first).
// Every relic belongs to one side, and only that side knows its story; each side's operators log their own lines.
const RELIC_NOTES = {
 "A FAMILY PHOTO": {
  "side": "human",
  "story": "Five people on a porch, squinting into the sun, the youngest looking at something off to the left. It was in a safe-deposit box with the deed to a house on a street nobody at Nine can place. Someone wrote five names on the back, and later crossed one out."
 },
 "A FAMILY CORD": {
  "side": "visitor",
  "story": "A cord with one knot for each of a lamp-line since home, thirty-six of them, the last tied the year we arrived. That line kept a cabin on Deck Three. There is room on the cord for forty more."
 },
 "A MUSIC BOX": {
  "side": "human",
  "story": "It plays eleven notes, then catches. A jeweler kept it in his own safe-deposit box, with a note: \"For Ana, when she's old enough.\" Hale played it over Nine's radio every night of the war, for the children."
 },
 "A KNOTTED SONG": {
  "side": "visitor",
  "story": "A lullaby tied in thread, so it can ride in a rig. It's eleven notes long, and we learned it off their radio in the war. Whoever raises a child ties it into the child's first rig, and our children think the stop is part of the song."
 },
 "A POCKET RADIO": {
  "side": "human",
  "story": "A pocket radio with the dial taped at the emergency band, and a strap that has been mended twice. The woman who carried it sat at the shelter doors with it at the same hour every day of the first year, writing in a notebook. Nine has the radio, and has never found the notebook."
 },
 "A VISITOR LETTER": {
  "side": "visitor",
  "story": "The letter we sent after the Night: who we are, why our drive pointed at them, and that we never fired. We read it on their emergency band at the same hour every day for a year. This copy rode in a rig through the war, and its first knots are worn smooth from checking."
 },
 "A PAPER CRANE": {
  "side": "human",
  "story": "A bird folded from a page of evacuation instructions; you can still read step four on one wing. Nine has made four hundred and twelve of them since, and stopped keeping the reason. This is the first, and one of its folds goes the wrong way."
 },
 "A THREAD CRANE": {
  "side": "visitor",
  "story": "A paper bird copied in thread by an operator who found one in a wreck. She got one wing wrong, and every copy since has kept the mistake. We don't know what the humans use them for; ours hang by the air plant and turn when it is working."
 },
 "A GLASS FEATHER": {
  "side": "human",
  "story": "Beach sand melted into the shape of a feather, clear at the quill and smoked at the tip. Nine says a warhead meant for the port fell short and did it. A diver sold the pieces as charms through the war, and kept the best one."
 },
 "A HULL TILE": {
  "side": "visitor",
  "story": "A tile from the Ember's skin, with glass fused to one face. The section it came from burned up on the way down, with fourteen aboard, and never reached the ground: we watched it go. One of our rigs found this a long way inland, and we cannot say how it got there."
 },
 "A MESSAGE BOTTLE": {
  "side": "human",
  "story": "The note inside says the water is still good at the north pier, and to tell everyone. It washed up in the first spring, and the pier's water had gone bad by the time anyone went. Nine kept the bottle, and corked it again."
 },
 "A MESSAGE FLOAT": {
  "side": "visitor",
  "story": "A sealed float the size of a fist, with the letter tied inside. We dropped forty into their sea in the first year. This one was opened once, carefully, and closed again by someone with different hands."
 },
 "A DOG TAG": {
  "side": "human",
  "story": "A name, a number, a blood type. Scratched into the back, with something not made for scratching: IT WASN'T THEM. The chain was cut, not broken."
 },
 "A WOVEN NAME": {
  "side": "visitor",
  "story": "A human's name, tied in thread, copied letter by letter by someone who couldn't read it. In the fourth year a human walked toward one of our rigs by the river with empty hands, and did not reach it. We tie the names of our dead into our rigs, and this was the first that wasn't ours."
 },
 "A BENT MEDAL": {
  "side": "human",
  "story": "For Valor in the Defense of the Upper Districts. Every crew at one battery got one in the first year, and most are still worn at Nine on the day of the Night. This one is bent double, and it took a vise to do it."
 },
 "A WATCH LOG": {
  "side": "visitor",
  "story": "Ixil's watch log for the Night, tied as it happened. The knots get closer together as it goes, and every span ends in the same short one. Ixil had a copy tied into every rig in the war, in case a human ever asked what it says."
 },
 "A BUS PASS": {
  "side": "human",
  "story": "Good for the month of the Night, on Route 9. That night the last Route 9 bus went past the end of its line with forty people on board, and stopped under the interchange at Exit Nine. The driver has never asked for the pass back."
 },
 "A SHUTTLE LIST": {
  "side": "visitor",
  "story": "Forty names for the first shuttle down, chosen by lot. No shuttle flew. Thessa is the lamp of one of the forty, and tied the list into her rig so the names would be on the ground."
 },
 "A DOOR KEY": {
  "side": "human",
  "story": "To apartment 4C, 31 Alder Street, which isn't standing anymore. Its owner left a spare in a safe-deposit box before going to stay with a sister for a week, the week of the Night. Operators try it in doors anyway."
 },
 "A DECK THREE KEY": {
  "side": "visitor",
  "story": "The Ember was built without locks. When Deck Three's air began to fail, we sealed it and made a key, the first in nine hundred years, so nobody would go back for their things. Someone who had lived there carried a copy in their rig."
 },
 "A ROAD ATLAS": {
  "side": "human",
  "story": "A route highlighted in yellow to Lake Ellery, and a coffee ring on page 40. The first interchange out of the city is circled in pen, and the atlas numbers it Exit 31. A family meant to drive that way the morning after the Night."
 },
 "A VOYAGE MAP": {
  "side": "visitor",
  "story": "The Ember's route, nine hundred years long, tied on one cord: you read it by pulling it through your hold, and it takes most of a day. Near the end there are two knots for the landing, side by side, and only the second is true. We tied a copy into the first rigs we built."
 },
 "A FIELD NOTE": {
  "side": "human",
  "story": "One page, folded small enough for a boot: \"Six of them, blowing a horn over and over, like they wanted us to hear.\" The rest of the notebook is still at Four."
 },
 "A LANDING LAMP": {
  "side": "visitor",
  "story": "A cabin lamp with a carrying loop tied on, and the wick burned almost to nothing. The six took it down with them at Four, lit. It is the only thing of theirs that has come back to us."
 },
 "A CEASEFIRE FLAG": {
  "side": "human",
  "story": "A white sheet on a pipe, with two holes burned through it. In the fifth year a Nine operator walked a rig toward a Visitor rig by the river carrying it, and the Visitor rig fired. Nine's crews pulled it out of the wreck themselves."
 },
 "A WHITE RAG": {
  "side": "visitor",
  "story": "A strip of white cloth, knotted to tie on a limb. In the fifth year a human rig came at one of ours by the river behind a white sheet, and fired from behind it; when we learned what white cloth is supposed to mean to them, we gave every rig a strip. The oldest strips were all cut from one sheet."
 },
 "A HEADSET": {
  "side": "human",
  "story": "An operator's headset, the foam on the left ear worn through. The rig it drove has been walking on its own for nine years, caching what it loots in one vault, under a war order nobody cancelled. This was in the vault, with the cord cut."
 },
 "A COLD STAR-LAMP": {
  "side": "visitor",
  "story": "A cabin lamp, never lit on the shore. Its operator sent it down in their rig, and the rig kept working for a year after they died, caching what it found the way it was told to. There is a place kept for it in the corridor."
 },
 "A RED KITE": {
  "side": "human",
  "story": "A twelve-year-old flew it off a roof in the first spring, while the sky was still brown, so anyone alive would see where people were. She flew it every clear day for a month. The family carried it to Nine with the string still knotted to a chair leg."
 },
 "A SIGNAL MIRROR": {
  "side": "visitor",
  "story": "A hand mirror from a cabin on the Ember. In the first spring someone held it to a window on every pass for a month, flashing at one red speck on a brown coast. There are twenty-nine scratches on the back."
 },
 "A WEATHER VANE": {
  "side": "human",
  "story": "An iron rooster with a deed number stamped under one foot. A family took it down from their farm in the hills east of the city in the first year, meaning to put it back up. Their grandchildren at Nine can still point to where."
 },
 "A SEED CASE": {
  "side": "visitor",
  "story": "Four hundred cells, each the size of a seed, scorched down one side. Every catch is open. It rode on the first machine we sent to the hills."
 }
};
// operator logs on the launch screen: your own side's, and now and then a line that reads either way
const LOGS = {
  "human": [
    "LOG: THE COUNCIL SAYS THEY BOMBED US. GRANDMA SAYS THEY NEVER FIRED.",
    "LOG: PURIFIER 4 IS DOWN AGAIN. WE NEED COPPER.",
    "LOG: A VISITOR RIG TOOK THE FILTERS. ALL OF THEM.",
    "LOG: WE HAVE FOLDED 412 CRANES.",
    "LOG: THE SUNFLOWER SEEDS STILL WON'T COME UP.",
    "LOG: KADE BURNED THE LETTER. HE KEPT ONE THREAD.",
    "LOG: EXIT FOUR CALLED TODAY. STATIC FOR FOUR MINUTES, THEN THE CARRIER DROPPED.",
    "LOG: FLOWERS IN THE CRATER BY THE RIVER. THEY STAIN YOUR GLOVES BLUE.",
    "LOG: THE WALL STILL STANDS DOWN FOR ITS CREWS. WE USE THEIR LIFTS.",
    "LOG: SOMEONE WOVE MY NAME INTO A WRECK.",
    "LOG: THE LIFT CAME. SO DID THE YELLOW ONES.",
    "LOG: THE CELL CAME BACK OVER THE WALL. THE RIG DIDN'T.",
    "LOG: PURIFIERS AT 61 PERCENT. LAST YEAR, 64.",
    "LOG: BEANS CAME UP IN THE BED BY THE FLOWERS. NOWHERE ELSE.",
    "LOG: GRANDPA WAS AT FOUR WHEN THEY LANDED. HE WON'T TALK ABOUT IT.",
    "LOG: MY RIG HAS NINETEEN KILL MARKS FROM THE WAR. NONE OF THEM ARE MINE.",
    "LOG: TRUCK DRIVER SAYS SHE SAW LIGHTS IN THE HILLS EAST OF THE CITY.",
    "LOG: A VISITOR SAID GOOD NIGHT ON THE WALL CHANNEL. THREE POSTS CLICKED OFF.",
    "LOG: THE CAMP PAID IN COPPER. WE TOOK THE JOB.",
    "LOG: RIG 6 CAME BACK FULL. NOBODY WAS RUNNING IT.",
    "LOG: MY UNCLE SAYS HE'D DO IT AGAIN. HE WEARS THE MEDAL EVERY YEAR.",
    "LOG: SHOT DOWN TODAY BY A VOICE I KNOW. I'M DONE SAYING GOOD NIGHT.",
    "LOG: GRANDDAD HAS A DEED TO A FIELD IN THE EAST HILLS. HE KEEPS IT IN HIS BOOT.",
    "LOG: FLEW FOR THE CAMP. NO FEET. REACHED FOR MY MUG AFTER AND MISSED.",
    "LOG: TRADER FROM PAST EXIT TWELVE WANTED TWICE AS MUCH FOR LEAGUE WIRE.",
    "LOG: PULLED A UNION-STAMPED CELL OUT OF A COMPACT RIG. BOTH WORK.",
    "LOG: BEA CLAMPED A VISITOR GIMBAL ONTO MY RAIL LANCE. ONLY TOOK TWO BOLTS."
  ],
  "visitor": [
    "LOG: A HUMAN RIG AND I WANTED THE SAME PUMP. IT GOT THERE FIRST.",
    "LOG: THE AIR IS THINNER. WE GO DOWN AGAIN.",
    "LOG: THE CAMP IN THE HILLS HAS WATER NOW.",
    "LOG: THIS RIG STILL HAS WAR ORDERS IN IT. WE LEAVE THEM.",
    "LOG: THREE MORE ROOMS SEALED THIS CYCLE.",
    "LOG: ANOTHER LAMP IN THE CORRIDOR TONIGHT.",
    "LOG: A HUMAN RIG CARRIED A MUSIC BOX PAST ME. I LET IT.",
    "LOG: AIR PLANT AT 58 PERCENT. LAST YEAR, 61.",
    "LOG: THEIR TIDE STILL COMES IN TWICE A DAY.",
    "LOG: WE CAME DOWN. WE STILL CANNOT BREATHE IT.",
    "LOG: WE STILL TIE THEM LETTERS. WE DON'T SEND THEM ANYMORE.",
    "LOG: OUR GREEN REACHED THE RIVER THIS YEAR.",
    "LOG: THE YELLOW WATCHERS OPEN THE DOOR, THEN SHOOT WHOEVER USES IT.",
    "LOG: THE RIG WAS STILL LOOTING WHEN WE FOUND ITS OPERATOR.",
    "LOG: THE EMBER WENT OVER TONIGHT. NOBODY ON IT NOW.",
    "LOG: NINE PAID MORE TODAY. WE FLEW FOR NINE.",
    "LOG: A HUMAN POST LEFT FILTERS IN AN OPEN CRATE. WE LEFT COPPER.",
    "LOG: SIX HUNDRED LAMPS, AND NOBODY BORN TO THEM.",
    "LOG: FLEW FOR NINE. HIGH LENS, NARROW VIEW. THE STREET HAD A BACK TO IT.",
    "LOG: WE PUT HER UNDER THE GREEN. ON THE EMBER SHE WOULD HAVE FED US.",
    "LOG: THESSA SAYS THE SHORE HAS NO LAST CABIN. TAVI SAYS THE AIR DOES.",
    "LOG: THEY BURNED THEIR OWN SHORE. HESH SAYS THAT IS LETTING GO OF IT.",
    "LOG: FITTED A HUMAN RIOT COLLAR ONTO A SEED BLOOM. THEIR GAUGES MATCH OURS."
  ],
  "either": [
    "LOG: FLOWERS GROW BEST IN THE CRATERS.",
    "LOG: SOME RIGS KEEP LOOTING AFTER THE SIGNAL DROPS.",
    "LOG: THE WALL GUNS SOUND LIKE THUNDER WHEN THEY COME BACK.",
    "LOG: A BIRCH TREE IS GROWING THROUGH THE ROOF OF A BANK.",
    "LOG: THE BIRDS CAME BACK TO THE OVERPASS.",
    "LOG: FOUND A KETTLE ON A STOVE, LID STILL ON. LEFT IT.",
    "LOG: NOBODY ASKS WHO YOU FLY FOR. THAT'S THE RULE.",
    "LOG: POST 31 WENT QUIET. WE CHECK ON IT NEXT STAND-DOWN.",
    "LOG: STRIP-BAY BENCH HAD A NAIL DRIVER RAIL TAPED TO A HULL STITCHER. IT RAN."
  ]
};
// the voices on the link: Hale (Nine) and Ixil (the camp) give the keeper jobs. The first launch line is a new player's first
const VOICES = {
  "human": {
    "launch": [
      "HALE: KEEPER. NINE NEEDS COPPER. WATCH FOR THE YELLOW ONES.",
      "HALE: PURIFIER 4 IS DOWN AGAIN. BRING BACK WIRE.",
      "HALE: THE COUNCIL WANTS RELICS AGAIN. BRING ONE IF YOU SEE ONE.",
      "HALE: STAY OFF THE PLAZA. GET OUT BEFORE THE GATES.",
      "HALE: THE KIDS CHALK YOUR LOADS ON THE TRUCK DOOR.",
      "HALE: IF YOU SEE A RIG FROM EXIT FOUR, TELL ME.",
      "HALE: KADE'S RIG IS OUT TODAY. I CAN'T TELL YOU WHICH ONE.",
      "HALE: THAT RIG FOUGHT TWELVE YEARS. BRING IT BACK."
    ],
    "home": [
      "HALE: LOAD'S IN. THAT'S A WEEK OF CLEAN WATER.",
      "HALE: TRUCK COMES THURSDAY. THE KIDS WILL BE ON THE ROOF.",
      "HALE: GOOD. SAME TIME TOMORROW.",
      "HALE: THE COUNCIL SAYS THANKS. SO DO I."
    ],
    "down": [
      "HALE: RIG'S GONE. BEA ALREADY KNOWS.",
      "HALE: THE CITY KEEPS WHAT IT KEEPS. GO AND EAT.",
      "HALE: WE'LL BUILD ANOTHER. WE ALWAYS DO.",
      "HALE: YOU'RE STILL ON THE WALL. THAT'S WHAT MATTERS."
    ]
  },
  "visitor": {
    "launch": [
      "IXIL: KEEPER. WE NEED FILTERS. THE AIR WILL NOT WAIT.",
      "IXIL: DECK SEVEN'S AIR IS THINNER. WE NEED COPPER.",
      "IXIL: IF A RIG CARRIES WHITE CLOTH, DO NOT FIRE.",
      "IXIL: MY HANDS ARE TOO SLOW NOW. YOU TAKE IT.",
      "IXIL: SIX OF US WENT DOWN ONCE. WE STILL TIE THEIR NAMES.",
      "IXIL: THE YELLOW WATCHERS ARE NOT ANGRY. DO NOT BE ANGRY BACK.",
      "IXIL: THIS RIG GUARDED OUR FIELDS IN THE WAR. BE KIND TO IT.",
      "IXIL: THE POSTS NEED FILTERS. THE HILLS NEED WIRE. BRING EITHER.",
      "IXIL: THESSA'S RIG IS OUT TODAY. YOU WILL NOT KNOW WHICH ONE.",
      "IXIL: THEY HAVE TWO EYES. THESSA SAYS YOU NEVER KNOW WHICH ONE IS LOOKING."
    ],
    "home": [
      "IXIL: THE LOAD IS HERE. IT IS COUNTED.",
      "IXIL: WE WILL BREATHE EASIER THIS CYCLE.",
      "IXIL: THESSA ASKED WHICH POST IT CAME FROM. WE TOLD HER.",
      "IXIL: IT IS ALL HERE. WE WILL USE ALL OF IT."
    ],
    "down": [
      "IXIL: THE RIG IS GONE. WE WILL TIE ITS NAME.",
      "IXIL: ONE LESS FRAME ON THE EAST WALL. WE GO ON.",
      "IXIL: THE CELL CAME OVER THE WALL. ONE THING ALWAYS COMES HOME.",
      "IXIL: THE GATES OPEN AGAIN FURTHER ALONG. WE WILL BE HERE."
    ]
  }
};
// the buyers' jobs on the wall channel (see Bounties): each match, three of each side's are offered
const BOUNTIES = {
 "human": [
  {
   "id": "water",
   "name": "PURIFIER PARTS",
   "desc": "GET OUT WITH 250 SALVAGE",
   "pay": 200,
   "goal": "banked",
   "n": 250,
   "why": "Purifier 4 is down again, and Nine drinks what the purifiers make."
  },
  {
   "id": "copper",
   "name": "COPPER RUN",
   "desc": "GET OUT WITH 350 SALVAGE",
   "pay": 200,
   "goal": "banked",
   "n": 350,
   "why": "The purifiers' pumps eat copper faster than anything else."
  },
  {
   "id": "truck",
   "name": "FULL TRUCK",
   "desc": "GET OUT WITH A FULL BAG",
   "pay": 200,
   "goal": "full",
   "why": "The truck runs out to the wall once a week, and Nine wants it full."
  },
  {
   "id": "clear",
   "name": "CLEAR THE FIELD",
   "desc": "DOWN 2 RIGS",
   "pay": 400,
   "goal": "kills",
   "n": 2,
   "why": "Fewer rigs in the city means more left for Nine's next window."
  },
  {
   "id": "three",
   "name": "THREE DOWN",
   "desc": "DOWN 3 RIGS",
   "pay": 400,
   "goal": "kills",
   "n": 3,
   "why": "Nine pays most for a city with nobody else in it."
  },
  {
   "id": "council",
   "name": "THE COUNCIL'S ASK",
   "desc": "GET OUT WITH A RELIC",
   "pay": 200,
   "goal": "relics",
   "n": 1,
   "why": "The council pays for relics, and nobody at Nine asks why."
  },
  {
   "id": "bank",
   "name": "BANK JOB",
   "desc": "CRACK A VAULT",
   "pay": 200,
   "goal": "vaults",
   "n": 1,
   "why": "Bank vaults hold what the war cached, and Nine wants it before the Visitors get it."
  },
  {
   "id": "sweep",
   "name": "SWEEP THE BLOCK",
   "desc": "OPEN 6 CRATES",
   "pay": 100,
   "goal": "crates",
   "n": 6,
   "why": "Wire, cells, filters: Nine needs the small things most."
  },
  {
   "id": "yellow",
   "name": "THE YELLOW ONES",
   "desc": "DOWN A SENTRY",
   "pay": 100,
   "goal": "sentries",
   "n": 1,
   "why": "A sentry is a security robot full of good parts."
  },
  {
   "id": "quick",
   "name": "IN AND OUT",
   "desc": "GET OUT WITH 100 SALVAGE WITHIN 1:30",
   "pay": 200,
   "goal": "fast",
   "n": 90,
   "min": 100,
   "why": "Nine pays more for a load that gets out before the fighting starts."
  },
  {
   "id": "scratch",
   "name": "NOT A SCRATCH",
   "desc": "GET OUT WITH 100 SALVAGE WITHOUT BEING HIT",
   "pay": 400,
   "goal": "unhurt",
   "n": 100,
   "why": "A rig that comes home whole costs Nine nothing to fix."
  },
  {
   "id": "hold",
   "name": "HOLD THE CITY",
   "desc": "BE THE LAST RIG STANDING",
   "pay": 400,
   "goal": "last",
   "why": "The last rig standing takes what the others dropped, and Nine wants all of it."
  }
 ],
 "visitor": [
  {
   "id": "air",
   "name": "AIR PLANT PARTS",
   "desc": "GET OUT WITH 200 SALVAGE",
   "pay": 200,
   "goal": "banked",
   "n": 200,
   "why": "The air plants need filters, pumps and copper, every week."
  },
  {
   "id": "catalyst",
   "name": "CATALYST",
   "desc": "GET OUT WITH A FULL BAG",
   "pay": 200,
   "goal": "full",
   "why": "The air plants' catalyst comes out of old cars' exhausts, a little from each."
  },
  {
   "id": "rag",
   "name": "WHITE RAG",
   "desc": "GET OUT WITH 100 SALVAGE, DOWNING NO RIGS",
   "pay": 100,
   "goal": "clean",
   "n": 100,
   "why": "To prove a run can be made without adding a knot to the cord, or costing another crew a frame it cannot replace."
  },
  {
   "id": "quiet",
   "name": "QUIET HANDS",
   "desc": "GET OUT WITH 150 SALVAGE WITHOUT BEING HIT",
   "pay": 400,
   "goal": "unhurt",
   "n": 150,
   "why": "A rig that comes back without a scratch needs no parts, and the camp has none to spare."
  },
  {
   "id": "watchers",
   "name": "YELLOW WATCHERS",
   "desc": "DOWN A SENTRY",
   "pay": 100,
   "goal": "sentries",
   "n": 1,
   "why": "The yellow watchers guard what the camp needs."
  },
  {
   "id": "two",
   "name": "TWO WATCHERS",
   "desc": "DOWN 2 SENTRIES",
   "pay": 400,
   "goal": "sentries",
   "n": 2,
   "why": "Two watchers down opens a whole block for the camp's next launch."
  },
  {
   "id": "study",
   "name": "A HUMAN THING",
   "desc": "GET OUT WITH A RELIC",
   "pay": 200,
   "goal": "relics",
   "n": 1,
   "why": "The camp studies every human thing it can get, to understand the people it lives beside."
  },
  {
   "id": "vaults",
   "name": "THE OLD VAULTS",
   "desc": "CRACK 2 VAULTS",
   "pay": 400,
   "goal": "vaults",
   "n": 2,
   "why": "Some of the vaults hold what the camp's own rigs cached in the war."
  },
  {
   "id": "glean",
   "name": "GLEANING",
   "desc": "OPEN 8 CRATES",
   "pay": 100,
   "goal": "crates",
   "n": 8,
   "why": "The Visitors' rigs were built to work a field row by row, and that is how the camp wants a block worked."
  },
  {
   "id": "guns",
   "name": "BEFORE THE GUNS",
   "desc": "GET OUT WITH 150 SALVAGE WITHIN 2:00",
   "pay": 200,
   "goal": "fast",
   "n": 120,
   "min": 150,
   "why": "The camp would rather have a small load early than lose a big one late."
  },
  {
   "id": "deep",
   "name": "DEEP SHIFT",
   "desc": "GET OUT IN THE LAST 30 SECONDS WITH 100 SALVAGE",
   "pay": 400,
   "goal": "late",
   "n": 30,
   "min": 100,
   "why": "The last half-minute is when everyone else has gone."
  },
  {
   "id": "last",
   "name": "LAST LIGHT",
   "desc": "BE THE LAST RIG STANDING",
   "pay": 400,
   "goal": "last",
   "why": "Whoever is left standing takes what everyone else dropped."
  }
 ]
};
// gun and attachment origins, taken word for word from LORE.md (Guns and attachments)
const GUN_NOTES = {
  pistol:   "The standard Compact forearm sidearm, bolted into every surplus humanoid frame before it left the factory. Short, reliable, and stamped in the hundreds of thousands for quiet-war patrols.",
  rifle:    "The quiet wars' line rifle, stamped by the tens of thousands in Compact and Union depots. Built to trade fire down depot lanes at mid range and keep cycling in dust.",
  scatter:  "A close-quarters breach gun built for factory-floor and stairwell fights in the border wars. Heavy recoil, short reach, six heavy shot per cycle.",
  smg:      "Not a weapon at all—a high-speed steel-decking riveter from Carrow's high-rise sites, with the contact safety wired down so it sprays fasteners down a street.",
  bouncer:  "Carrow municipal riot-control gear, built to skip hard composite slugs round street corners and behind barricades. The city's precinct lockers were still full of them when the gates shut.",
  frag:     "A Compact squad-support launcher built to lob slow, high-explosive shells over low walls and into sandbag bunkers. Heavy enough that a rig braces hard before it fires.",
  nailer:   "A framing driver from the port and rail yards, wound to sink steel spikes through hardwood and I-beam webs. Straight, flat, and built to punch clean through one frame into the next.",
  rail:     "The quiet wars' anti-rig rifle. Slow to charge and heavy on the leg servos, built to drop another machine across an open yard in two shots before it could duck behind a wall.",
  thorn:    "A light seed-injector built to drive pioneer seed into packed dirt and gravel without a rig having to kneel. Every Visitor frame starts with one on its lower rail.",
  chorus:   "A rapid-cycling hull-repair riveter from the Ember's maintenance decks, built to stitch patch plate over micrometeorite scars. High rate, sharp bite against metal plating.",
  bloom:    "A wide-bore broadcast planter built to puff six coated pioneer seeds at once across broken rock. The hard seed hulls skip off flat stone before they settle.",
  swarm:    "A fine-bore root-aerator and nutrient injector pulled from the ship's hydroponics bays, with the depth stop ground off so its needles fly fast and straight through thin casing.",
  echo:     "A long-arm sealant and splice launcher from the Ember's cargo trusses, built to bank a patch plug off a girder into a joint a straight line could not reach.",
  pod:      "A heavy pioneer-pod launcher built to lob a whole soil-binder cluster from a ridge onto a crater floor. Slow in the air, wide when it bursts.",
  spear:    "A focused cutting laser from the Ember's shipwright bays, built to slice structural ribs clean through in vacuum. It hums instead of banging and leaves no brass on the asphalt.",
  greeting: "A heavy thermal beam built to section damaged deck bulkheads from a safe distance. Slow to cycle and heavy on a rig's lift fans, made to part thick plate from across a street.",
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
const LORE_SIDES = { Kade: 'human', Juno: 'human', Ixil: 'visitor', Thessa: 'visitor' };
module.exports = { RELIC_NOTES, GUN_NOTES, MOD_NOTES, LOGS, VOICES, BOUNTIES, LORE_SIDES };
