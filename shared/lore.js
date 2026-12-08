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
  "story": "A twelve-year-old flew it off a roof in the first spring, while the sky was still brown, so anyone alive would see where people were. She flew it every clear day for a month. The family carried it to Nine with the string knotted to a chair leg."
 },
 "A SIGNAL MIRROR": {
  "side": "visitor",
  "story": "A hand mirror from a cabin on the Ember. In the first spring someone held it to a window on every pass for a month, flashing at one red speck on a brown coast. There are twenty-nine scratches on the back."
 },
 "A WEATHER VANE": {
  "side": "human",
  "story": "An iron rooster with a deed number stamped under one foot. A family took it down from their farm in the hills east of the city in the first year, meaning to put it back up. Their grandchildren at Nine can point to the ridge from the overpass."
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
    "LOG: I TOLD MY MOTHER WHAT THEY SAY ABOUT FOUR. SHE ASKED WHO PAID ME.",
    "LOG: SIX YEARS ON THE WALL. THE SCHOOL ASKED ME TO TALK. I TALKED ABOUT LIFTS.",
    "LOG: TRADER PAST EXIT TWENTY SAYS HIS PEOPLE TELL THE NIGHT DIFFERENTLY.",
    "LOG: KIDS BURNED A PATCH OF THE PALE FLOWERS. TWO OF THEM ARE SICK.",
    "LOG: MY SISTER WENT HOME TO SIX AFTER FOUR YEARS. SHE WAS BACK IN ONE.",
    "LOG: NINE PAINTS NAMES ON THE OVERPASS PILLARS. THE ROUTE 9 PILLAR IS BARE.",
    "LOG: MARSH'S WASH TAKES A TWENTIETH AT THE NORTH BAY. EVERYONE PAYS IT.",
    "LOG: SEVEN'S PEOPLE WORK THE BEAN BEDS. TWO HUNDRED OF THEM, ZERO SEATS.",
    "LOG: VISITOR RIG FROZE DEAD IN THE STREET. THOUGHT IT WAS AIMING. IT WASN'T.",
    "LOG: TOMAS MARKED ANOTHER LINE BY HIS BUNK. HIS SISTER THINKS HE WORKS BOARD."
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
    "LOG: THE EMBER WENT OVER AT DUSK. ALL ITS WINDOWS DARK.",
    "LOG: NINE PAID MORE TODAY. WE FLEW FOR NINE.",
    "LOG: A HUMAN POST LEFT FILTERS IN AN OPEN CRATE. WE LEFT COPPER.",
    "LOG: SIX HUNDRED LAMPS IN THE CORRIDOR. NO EGG WARMED IN SIX YEARS.",
    "LOG: FLEW FOR NINE. HIGH LENS, NARROW VIEW. THE STREET HAD A BACK TO IT.",
    "LOG: WE PUT HER UNDER THE GREEN. ON THE EMBER SHE WOULD HAVE FED US.",
    "LOG: THESSA SAYS THE SHORE HAS NO LAST CABIN. TAVI SAYS THE AIR DOES.",
    "LOG: THEY BURNED THEIR OWN SHORE. HESH SAYS THAT IS LETTING GO OF IT.",
    "LOG: THE LITTLE KNOT ON OUR NEIGHBOUR'S CORD. MY ROW CHANGES THE SUBJECT.",
    "LOG: THE EMBER'S DISH POINTS AT THE SHORE. THE LAST CREW LEFT IT THERE.",
    "LOG: THE CHILDREN ASK WHY WE HIDE. TAVI HANDS THEM THE AIR COUNT.",
    "LOG: WE CUT THE OLD GREEN AND BURY IT DEEP. WE DO NOT BURN IT.",
    "LOG: A HUMAN RIG HELD ITS HANDS OPEN IN THE PLAZA. I FIRED BEFORE THE GRAB.",
    "LOG: WE SEALED CABIN NINE TO KEEP THE COLD STORE RUNNING.",
    "LOG: HUMAN VOICE KEPT DRIFTING OFF THE WIRE. HARD TO TELL IF THEY ATTENDED.",
    "LOG: THE EAST RUN CALLS ITSELF THE ROW NOW. TAVI DOES NOT LIKE THE WORD.",
    "LOG: HESH REFUSED A WHITE-RAG JOB AGAIN. TOOK THE SENTRY RUN INSTEAD."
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
    "LOG: POST 12 SAYS THE NORTH MAST'S BOARD WAS LIT ALL NIGHT.",
    "LOG: MORE SHOES IN THE PLAZA TODAY. STANDING IN PAIRS, IN ROWS.",
    "LOG: CROWS LIFT OFF THE WALL TEN SECONDS BEFORE THE GUNS COME BACK.",
    "LOG: LIFT PRINTED ANOTHER LOOTING FINE FOR MY FRAME. WE PAPERED THE DOOR.",
    "LOG: SEF FEELS THE WALL GUNS THROUGH THE FLOOR BEFORE THE SIRENS START.",
    "LOG: DRAGGED OUR DOWNED FRAME OUT AT STAND-DOWN. STRIPPED, STILL STANDS."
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
      "HALE: THAT RIG FOUGHT TWELVE YEARS. BRING IT BACK.",
      "HALE: CHECK THE VAULTS. FOLKS PUT HALF THEIR LIVES IN BOXES THAT YEAR.",
      "HALE: MARSH'S SCALE RUNS LIGHT AT THE NORTH BAY. WATCH YOUR WEIGHT."
    ],
    "home": [
      "HALE: LOAD'S IN. THAT'S A WEEK OF CLEAN WATER.",
      "HALE: TRUCK COMES THURSDAY. THE KIDS WILL BE ON THE ROOF.",
      "HALE: GOOD. SAME TIME TOMORROW.",
      "HALE: THE COUNCIL SAYS THANKS. SO DO I.",
      "HALE: SEVEN'S ROWS GET FIRST DRAW OFF THIS ONE. GOOD WORK.",
      "HALE: LOAD'S ON THE TRUCK. TELL BEA THE PUMP FITS."
    ],
    "down": [
      "HALE: RIG'S DOWN. BEA ALREADY KNOWS.",
      "HALE: THE CITY KEEPS WHAT IT KEEPS. GO AND EAT.",
      "HALE: WE'LL PATCH IT UP. WE ALWAYS DO.",
      "HALE: YOU'RE STILL ON THE WALL. THAT'S WHAT MATTERS.",
      "HALE: TOUGH BREAK. OREN'S GOT ANOTHER FRAME ON THE LIFT.",
      "HALE: KEEP YOUR HEAD DOWN. NEXT WINDOW OPENS FURTHER EAST."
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
      "IXIL: THEY HAVE TWO EYES. THESSA SAYS YOU NEVER KNOW WHICH ONE IS LOOKING.",
      "IXIL: I HEARD A COASTAL WEATHER VOICE FOR TEN YEARS. SHE NEVER KNEW.",
      "IXIL: HESH'S RIG IS OUT TODAY. DO NOT WAIT FOR IT TO HOLD FIRE."
    ],
    "home": [
      "IXIL: THE LOAD IS HERE. IT IS COUNTED.",
      "IXIL: WE WILL BREATHE EASIER THIS CYCLE.",
      "IXIL: THESSA ASKED WHICH POST IT CAME FROM. WE TOLD HER.",
      "IXIL: IT IS ALL HERE. WE WILL USE ALL OF IT.",
      "IXIL: COPPER GOES TO DECK FOUR'S SCRUBBER. WE WILL USE ALL OF IT.",
      "IXIL: THE COLD STORE HOLDS ANOTHER CYCLE. THE LOAD IS COUNTED."
    ],
    "down": [
      "IXIL: THE LINK IS DOWN. WE WILL HAUL THE FRAME FURTHER ALONG.",
      "IXIL: ONE LESS FRAME ON THE EAST WALL. WE GO ON.",
      "IXIL: THE CELL CAME OVER THE WALL. ONE THING ALWAYS COMES HOME.",
      "IXIL: THE GATES OPEN AGAIN FURTHER ALONG. WE WILL BE HERE.",
      "IXIL: WE WILL TIE THE FRAME'S NUMBER. ANOTHER WAITS AT THE LIFT.",
      "IXIL: THIS RUN ENDS HERE. ANOTHER WINDOW OPENS FURTHER ALONG."
    ]
  }
};
// the north mast crew (Oren, Bea, Tomas, Sef): spoken on the post's side of the link between launches
const CREW = {
  "launch": [
    "BEA: WELDED THE LEFT KNEE BACK ON. DON'T BRING IT HOME IN TWO PIECES.",
    "OREN: NORTH STRETCH OPENS IN TEN. LINK'S CLEAN.",
    "TOMAS: WALKED YOUR FRAME TO LIFT FOUR. GALLERY'S QUIET TODAY.",
    "SEF: FLOOR IS QUIET. THE WALL GUNS ARE DOWN.",
    "BEA: GOOD FRAME, THIS ONE. KEEP IT OFF THE PLAZA.",
    "OREN: FOURTEEN MINUTES TO NEXT PASS. DON'T CUT IT CLOSE.",
    "TOMAS: SUIT'S PATCHED. GET IT ON THE PAD AND I'LL HAUL IT.",
    "SEF: POST FILTERS HOLD TWO MORE CYCLES. BRING COPPER."
  ],
  "home": [
    "BEA: STILL IN ONE PIECE. I'LL WASH THE DUST OFF IN THE BAY.",
    "OREN: LIFT CLEARED THE WALL. SUPPER'S STILL WARM.",
    "TOMAS: HAULED YOUR LOAD TO THE BAY. HEAVY ONE TODAY.",
    "SEF: THE LOAD IS WASHED. WE EAT WHEN YOU ARE OUT OF THE CHAIR."
  ],
  "down": [
    "BEA: LINK'S DEAD. WE'LL DRAG THE HULL OUT NEXT WINDOW AND WELD IT.",
    "OREN: SIGNAL'S GONE. COME OUT OF THE CHAIR AND EAT.",
    "TOMAS: NO FRAME AT THE LIFT. I'LL CHECK THE CELL DROP.",
    "SEF: THE FLOOR SHOOK BEFORE THE SIREN. YOU ARE STILL HERE."
  ]
};
// archive milestone logs (stages 1, 2, 3 at 8, 16 and 24 relics): clocks tick down and later threads surface
const MILESTONE_LOGS = [
  {
    "minRelics": 8,
    "clocks": {
      "human": "LOG: PURIFIERS AT 59 PERCENT. LAST YEAR, 61.",
      "visitor": "LOG: AIR PLANT AT 56 PERCENT. LAST YEAR, 58."
    },
    "human": [
      "LOG: SOMEONE AGES BUS PASSES IN TEA. NINE BOUGHT THE FIRST CRANE THREE TIMES."
    ],
    "visitor": [],
    "either": [
      "LOG: RIG MARKED EXIT FOUR CAME OUT OF THE SOUTH RUN. ITS RADIO STAYED DEAD."
    ]
  },
  {
    "minRelics": 16,
    "clocks": {
      "human": "LOG: PURIFIERS AT 57 PERCENT. LAST YEAR, 59.",
      "visitor": "LOG: AIR PLANT AT 54 PERCENT. LAST YEAR, 56."
    },
    "human": [
      "LOG: NINE'S ACTING CLERK FILED TWELVE LOOTING FINES THIS MONTH. SAME STAMP."
    ],
    "visitor": [],
    "either": [
      "LOG: FOUND A SCHEDULE CARD IN LIFT NINE. DATED ELEVEN YEARS AFTER THE NIGHT.",
      "LOG: OREN KEEPS THE OLD LOGBOOK ON THE HIGH SHELF. HE WIPES THE DUST OFF IT."
    ]
  },
  {
    "minRelics": 24,
    "clocks": {
      "human": "LOG: PURIFIERS AT 54 PERCENT. LAST YEAR, 57.",
      "visitor": "LOG: AIR PLANT AT 51 PERCENT. LAST YEAR, 54."
    },
    "human": [
      "LOG: CLEAN SOIL FROM THE EAST VALLEY GREW BEANS TWICE AS HIGH THIS SPRING."
    ],
    "visitor": [
      "LOG: DECK SEVEN SEALED THIS MORNING. THESSA MOVED HER RAIL TO DECK FOUR.",
      "LOG: ASKED HESH WHAT THE YARD AT SEVEN BUILT. HESH SAID A DEPOT, AND LEFT."
    ],
    "either": []
  }
];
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
   "why": "To prove a run can be made without dropping another crew's link or costing a post parts it cannot spare."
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
   "why": "In the last half-minute the other crews have gone, and a careful rig works uncontested."
  },
  {
   "id": "last",
   "name": "LAST LIGHT",
   "desc": "BE THE LAST RIG STANDING",
   "pay": 400,
   "goal": "last",
   "why": "When no other rig is left in the sector, every part on the ground goes to the air plants."
  }
 ]
};
// longer documents from LORE.md: three public wall files open from the start (set: null), and recovered files unlocked as archive sets are finished
const DOCUMENTS = [
 {
  "id": "nine-card",
  "title": "EXIT NINE CARD FOR NEW ARRIVALS",
  "side": "human",
  "set": null,
  "body": "WELCOME TO EXIT NINE\n\nOn the Night of Two Suns, the ship arrived with its fire pointed at us, and the cities burned. We call them the Visitors because we never learned what they call themselves. Their ship was crippled that night. It's still up there, empty: you can watch it cross the sky. What's left of them came down at the east wall, and Nine's rigs kept them there.\n\nIf you go to work on the wall: you will hear them on the wall channel. Don't answer.\n\nDo not go into the cities. The dust will kill you. The Seal will kill you sooner. Do not drink from the ground. Drink from the purifiers. The purifiers work because operators bring back parts.\n\nYou will hear a lot of stories. Remember this one: we did not start it."
 },
 {
  "id": "visitor-child",
  "title": "WHAT EVERY VISITOR CHILD IS TOLD",
  "side": "visitor",
  "set": null,
  "body": "The ones who raised you were born on the Ember. You were born on the shore, and you cannot breathe it. We made our home dark, and we left it. We came nine hundred years to the shore. We told them who we were. Their fire reached us an hour before we did. When the Ember's air ran out, we came down beside their dead city, because they would not come there. There are fewer of us every year. The air plants are old, and we seal another room. We fought them for twelve years with machines, and never saw one. Now they live along the same wall, and we still have not. We go into their city for what we need. They go in for the same. That is all there is between us."
 },
 {
  "id": "maintenance",
  "title": "CARROW MAINTENANCE NOTICE",
  "side": "seal",
  "set": null,
  "body": "CARROW CITY CONTAINMENT. CIVIL DEFENSE. WALL DEFENSES STAND DOWN FOR SCHEDULED MAINTENANCE, ONE SECTION AT A TIME. MAINTENANCE LIFTS RUN DURING STAND-DOWN ONLY. CLEAR THE SECTOR BEFORE DEFENSES RESUME. LOOTING IS A CRIME UNDER THE EMERGENCY ACT. SECURITY UNITS WILL RESPOND."
 },
 {
  "id": "thessa-log",
  "title": "THESSA'S LOG",
  "side": "visitor",
  "set": "HOME",
  "body": "Deck Seven's air is thinner than last cycle, and I'm on the wall three shifts in four. Three more of us couldn't breathe it. The air plant needs filters and copper. The city has both.\n\nToday a human rig passed me in the ruins carrying a music box. It stopped and looked at me. I didn't shoot. It didn't shoot. Then a third rig came and we all shot.\n\nThe human rig still had the music box when it went down. I went back and looked."
 },
 {
  "id": "decoded",
  "title": "DECODED TRANSMISSION, CLASSIFIED",
  "side": "human",
  "set": "SIGNALS",
  "body": "WE ARE TWELVE THOUSAND PEOPLE. WE HAVE NO WEAPONS. WE HAVE TO SLOW DOWN, AND WHILE WE DO, OUR FIRE WILL POINT AT YOU. WE ARE SORRY. WE WILL TURN IT AWAY FROM YOUR CITIES AS SOON AS WE CAN.\n\nAssessment: consistent with a genuine message. Also consistent with deception. Do not release.\n\n(In another hand, initialed:) I think it's true. Do not release."
 },
 {
  "id": "wkrl",
  "title": "LAST BROADCAST, WKRL 88.1",
  "side": "human",
  "set": "THE SEA",
  "body": "—on every channel now. They're saying launches. They're saying it's not a drill. They're saying — they don't know whose. If you can hear this, get below ground. Get below ground now. We're getting reports from the— [static]"
 },
 {
  "id": "council-memo",
  "title": "COUNCIL MEMO, SEALED",
  "side": "human",
  "set": "THE NIGHT",
  "body": "To the Council of Exit Nine. Not for posting.\n\nThe launch records from the Ridgeline site are decrypted and filed. They do not match the school text.\n\nThis office recommends the file remain sealed until Purifier 4 is back at capacity, and reviewed then.\n\nRead and sealed. Pell, for the Council."
 },
 {
  "id": "ixil-testimony",
  "title": "IXIL'S TESTIMONY",
  "side": "visitor",
  "set": "THE NIGHT",
  "body": "I was on watch when it came. We had been listening to them for thirty years, and talking to them for one. That night every voice on their radio was frightened, and then they stopped, one city at a time.\n\nThen a light, and the ship was open in a hundred places.\n\nPeople ask me what the humans are like. I have heard ten thousand of their songs. I have never met one. I have only met their fire."
 },
 {
  "id": "seven-minutes",
  "title": "COUNCIL MINUTES, EXIT NINE, NINTH YEAR",
  "side": "human",
  "set": "THE CITY",
  "body": "Item 4. Request from Exit Seven: one purifier unit on loan following the east-valley raid on their machine house.\n\nMotion to send Purifier 4. Against: 5. For: 4. Motion fails.\n\nNote for the board: Seven's water house was destroyed by Visitor rigs. Post notice to all crews."
 },
 {
  "id": "the-count",
  "title": "THE COUNT",
  "side": "visitor",
  "set": "THE CITY",
  "body": "The long way: eleven more years, and our fire never on them. The count says three thousand of us do not see the ground. The short way: one year, and our fire on them at the end. We tell them first, and we ask. Of those old enough: for the short way, five thousand two hundred. For the long way, three thousand and some. We told them. We did not wait to hear what they would say."
 },
 {
  "id": "four-note",
  "title": "EXIT FOUR FIELD NOTE, SECOND YEAR",
  "side": "human",
  "set": "THE ROAD",
  "body": "Their ship came down past the mill at dawn, sounding something like a siren. We'd seen what the last one did to the cities. We didn't wait to find out what this one wanted."
 },
 {
  "id": "landing-party",
  "title": "THE LANDING PARTY",
  "side": "visitor",
  "set": "THE ROAD",
  "body": "Six of us went down in the second year, in a cargo lander we had fitted with seats and air. We sounded the greeting ahead of us, as loud as the horn would go. We heard it reach the ground.\n\nThen we heard nothing. There are six lamps for them in the corridor."
 },
 {
  "id": "war-order",
  "title": "WAR ORDER, EXIT NINE, FIFTH YEAR",
  "side": "human",
  "set": "THE WAR",
  "body": "ALL OPERATORS. VISITOR MACHINES CLEARING GROUND IN THE EAST VALLEY AGAIN. BURN THE FIELDS. DO NOT LET THEM DIG IN."
 },
 {
  "id": "field-log-5",
  "title": "FIELD LOG, FIFTH YEAR",
  "side": "visitor",
  "set": "THE WAR",
  "body": "The humans burned the east valley again. That was three seasons of planting. We will plant again, further up. We are fitting the cutters to keep their machines off the fields."
 },
 {
  "id": "juno-log",
  "title": "JUNO'S LOG",
  "side": "human",
  "set": "THE WAR",
  "body": "The Visitor rig by the river again. It didn't shoot. It hung over the water, low, and looked at the far bank, where the pale flowers are. It stayed there a long time.\n\nNext launch, a Visitor rig shot me down by the overpass. Maybe it wasn't the same one. I can't tell them apart.\n\nLater: found a Visitor wreck in the ruins with a strip of their thread-writing on it. Someone on the east run talked me through it on the channel, one knot at a time, while I held it. They didn't ask why. It's my call sign. It's next to theirs."
 },
 {
  "id": "kade-report",
  "title": "FIELD REPORT: VISITOR WRECK, THE YARD (KADE)",
  "side": "human",
  "set": "THE SKY",
  "body": "A cargo pod. It came down with the debris on the Night and buried itself in the yard. Opened the belly. No weapons, no mounts, no racks for any. Hundreds of sealed cells, each one made to hold something about the size of a seed.\n\nAll the cells were open. Empty. Whatever was in them is out.\n\nAssessment: it wasn't built for war. I don't know what it was built for."
 },
 {
  "id": "field-log-9",
  "title": "FIELD LOG, NINTH YEAR",
  "side": "visitor",
  "set": "THE SKY",
  "body": "We broke the machine yard at the seventh exit. Four big machines under a roof, built from the city's parts, guarded day and night. No rigs have come out of it since. We still do not know what it built."
 },
 {
  "id": "schedule-change",
  "title": "SCHEDULE CHANGE CARD",
  "side": "seal",
  "set": null,
  "minRelics": 16,
  "body": "STAND-DOWN REDUCED TO THREE MINUTES. SECURITY UNITS TO PROTECT DEPOSIT VAULTS FIRST. AUTHORIZED: RELAY MAST, NORTH WALL."
 },
 {
  "id": "mast-logbook",
  "title": "NORTH MAST LOGBOOK, EXTRACTS",
  "side": "human",
  "set": null,
  "minRelics": 24,
  "body": "NIGHT +14. Inside phone at West Gate rang six times. Act forbids manual lift release during core containment. Logged, unanswered.\n\nNIGHT +29. Inside phones quiet since 0400. East and south crews gone. Holding the board.\n\nYEAR 11, DAY 190. Stand-down cut from 60m to 3m, vaults prioritized. Entered with relay override. Ines asked so Carrow would last for the child. Keyed it in. —O."
 }
];
// the bots who appear in the lore fly for their own side (the rest pick either)
const LORE_SIDES = { Kade: 'human', Juno: 'human', Ixil: 'visitor', Thessa: 'visitor', Hesh: 'visitor' };
module.exports = { RELIC_NOTES, LOGS, MILESTONE_LOGS, VOICES, CREW, BOUNTIES, DOCUMENTS, LORE_SIDES };
