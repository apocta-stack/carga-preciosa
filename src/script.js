/**
 * Every word anyone says, in one place: [Spanish, English, how it is said].
 * The third item is only for recording the voices (scripts/voices.mjs); the game shows the first two.
 * The joke is always the truck, the road and the driver, never the people.
 */

/* ---------- things each rider says on their own ---------- */
export const SOLO = {
  dona: {
    yelp: [['¡Ay, Dios mío!', 'Oh my God!', 'screaming, dramatic'], ['¡Virgen santa!', 'Holy Virgin!', 'screaming'], ['¡Sinvergüenza!', 'You scoundrel!', 'shouting, furious']],
    shout: [['¡Espéreme, malcriado!', 'Wait for me, you brat!', 'shouting, out of breath'], ['¡Ya pagué!', 'I already paid!', 'shouting']],
    back: [['Ese era mi lugar.', 'That was my spot.', 'annoyed'], ['A mí no me deja nadie.', 'Nobody leaves me behind.', 'proud, out of breath']],
    quit: [['Ya, mejor camino.', "I'll walk, thanks.", 'fed up']],
    grumble: [['¡Animal!', 'You animal!', 'shouting, furious'], ['¡Me va a oír su mamá!', 'Your mother will hear about this!', 'shouting, furious']],
    wobble: [['¡Con cuidado, muchacho!', 'Careful, boy!', 'alarmed'], ['¡Ay, ay, ay!', 'Ay, ay, ay!', 'frightened']],
  },
  farmer: {
    yelp: [['¡Ah, caramba!', 'Oh, darn it!', 'screaming'], ['¡Mi sombrero!', 'My hat!', 'screaming, desperate'], ['¡Aquí me bajo!', 'This is my stop!', 'yelling, falling']],
    shout: [['¡Primo! ¡Se le cayó algo! ¡Yo!', 'Cousin! You dropped something! Me!', 'shouting, out of breath'], ['¡Ey! ¡Ey!', 'Hey! Hey!', 'shouting']],
    back: [['Buenas.', 'Hello again.', 'calm, polite'], ['¿Me perdí de algo?', 'Did I miss anything?', 'casual, out of breath'], ['Saludé a un primo.', 'I said hello to a cousin.', 'casual, out of breath']],
    quit: [['Me voy en burro.', "I'll take the donkey.", 'resigned']],
    grumble: [['¡Aprenda a manejar, primo!', 'Learn to drive, cousin!', 'shouting'], ['¡Bruto!', 'You brute!', 'shouting']],
    wobble: [['¡Epa!', 'Whoa!', 'startled'], ['¡Suave, primo!', 'Easy, cousin!', 'alarmed']],
  },
  boy: {
    yelp: [['¡Nooo!', 'Nooo!', 'screaming'], ['¡Mi celular!', 'My phone!', 'screaming, heartbroken'], ['¡Aaah, maje!', 'Aaah, dude!', 'screaming']],
    shout: [['¡Pare, maje, pare!', 'Stop, dude, stop!', 'shouting, out of breath'], ['¡Mi mochila va ahí!', 'My backpack is in there!', 'shouting']],
    back: [['Todo bien, siga.', 'All good, carry on.', 'cool, out of breath'], ['Fue a propósito.', 'I meant to do that.', 'cool, unconvincing']],
    quit: [['Ahí nos vemos.', 'See you there.', 'casual']],
    grumble: [['¡Estoy bien! ¡Nadie vio nada!', "I'm fine! Nobody saw that!", 'embarrassed, shouting'], ['¡Qué bárbaro!', 'Unbelievable!', 'shouting']],
    wobble: [['¡Uy!', 'Whoa!', 'startled'], ['¡Despacio, maje!', 'Slow down, dude!', 'alarmed']],
  },
  girl: {
    yelp: [['¡Ayyy!', 'Aaah!', 'screaming'], ['¡Mi pelo!', 'My hair!', 'screaming, horrified'], ['¡No, no, no!', 'No, no, no!', 'screaming']],
    shout: [['¡Mi bolsa va ahí!', 'My bag is in there!', 'shouting, out of breath'], ['¡Cero estrellas!', 'Zero stars!', 'shouting, indignant']],
    back: [['Ni una palabra.', 'Not one word.', 'icy, out of breath'], ['¿Quién me grabó?', 'Who filmed that?', 'suspicious'], ['Bonita vista allá abajo.', 'Lovely view down there.', 'sarcastic, out of breath']],
    quit: [['Me voy en bus.', "I'm taking the bus.", 'fed up']],
    grumble: [['¡Esto lo subo a internet!', 'This is going online!', 'shouting, furious'], ['¡Me debe un pasaje!', 'You owe me a fare!', 'shouting']],
    wobble: [['¡Ay, no, no!', 'Oh no, no!', 'frightened'], ['¡Agárrenme!', 'Hold me!', 'frightened']],
  },
  man: {
    yelp: [['¡Epaaa!', 'Whoaaa!', 'yelling'], ['¡Agárrense!', 'Hold on!', 'yelling'], ['¡Ay, mamá!', 'Oh, mama!', 'screaming']],
    shout: [['¡Una bajadita, nada más!', 'That was just a quick stop!', 'shouting, out of breath'], ['¡Tiempo fuera!', 'Time out!', 'shouting']],
    back: [['Permiso, permiso.', 'Excuse me, excuse me.', 'polite, out of breath'], ['Reingreso al partido.', 'Back in the game.', 'sports announcer, out of breath'], ['Vengo por mi vuelto.', 'I came back for my change.', 'dignified, out of breath']],
    quit: [['Dígale a mi mamá.', 'Tell my mother.', 'resigned, sad']],
    grumble: [['¿Y el vuelto?', 'And my change?', 'shouting, indignant'], ['¡Tarjeta roja!', 'Red card!', 'shouting, furious']],
    wobble: [['¡Despacio!', 'Slow down!', 'shouting'], ['¡Ese es mi pie!', "That's my foot!", 'in pain']],
  },
  woman: {
    yelp: [['¡Ay, no!', 'Oh, no!', 'screaming'], ['¡Mis tomates!', 'My tomatoes!', 'screaming, desperate'], ['¡Auxilio!', 'Help!', 'screaming, dramatic']],
    shout: [['¡Mis compras van ahí!', 'My shopping is in there!', 'shouting, out of breath'], ['¡Me esperan a cenar!', "They're expecting me for dinner!", 'shouting']],
    back: [['¿Quién se comió mi pan?', 'Who ate my bread?', 'suspicious, out of breath'], ['Aquí no ha pasado nada.', 'Nothing happened here.', 'dignified'], ['Los huevos van bien.', 'The eggs are fine.', 'proud, out of breath']],
    quit: [['Los tomates pagan su pasaje.', 'The tomatoes can pay their own fare.', 'fed up']],
    grumble: [['¡Ya casi llegábamos!', 'We were almost there!', 'shouting, indignant'], ['¡Ya se hizo salsa!', "Well, that's sauce now!", 'shouting, furious']],
    wobble: [['¡Los huevos! ¡Los huevos!', 'The eggs! The eggs!', 'alarmed'], ['¡Con cuidado!', 'Careful!', 'alarmed']],
  },
  mother: {
    yelp: [['¡El bebé!', 'The baby!', 'screaming'], ['¡Agárralo!', 'Catch him!', 'screaming'], ['¡Ay, no, no!', 'Oh no, no!', 'screaming']],
    shout: [['¡Oiga, somos dos!', 'Hey, there are two of us!', 'shouting, out of breath'], ['¡El niño ya pagó!', 'The baby already paid!', 'shouting']],
    back: [['Y sigue dormido.', "And he's still asleep.", 'amazed, whispering'], ['Ni se despertó.', "He didn't even wake up.", 'proud, out of breath']],
    quit: [['Caminando se duerme mejor.', 'He sleeps better when I walk.', 'tired']],
    grumble: [['¡Mejor maneja el bebé!', 'The baby drives better!', 'shouting, furious'], ['¡Oiga! ¡Que hay niños!', 'Hey! There are children!', 'shouting']],
    wobble: [['¡Oiga! ¡Que hay niños!', 'Hey! There are children!', 'shouting'], ['¡Que se despierta!', "You'll wake him!", 'loud whisper']],
  },
  kid: {
    yelp: [['¡Mamiii!', 'Mommyyy!', 'screaming'], ['¡Yuujuuu!', 'Woohooo!', 'delighted, shouting'], ['¡Estoy volando!', "I'm flying!", 'delighted, shouting']],
    shout: [['¡Espéreme, espéreme!', 'Wait for me, wait for me!', 'shouting, out of breath'], ['¡Yo primero!', 'Me first!', 'excited, shouting']],
    back: [['¡Otra vez!', 'Again!', 'delighted, out of breath'], ['¿Ya llegamos?', 'Are we there yet?', 'whining'], ['¡Encontré un sapo!', 'I found a toad!', 'delighted, out of breath']],
    quit: [['Tengo hambre.', "I'm hungry.", 'sulky']],
    grumble: [['¡Más rápido la próxima!', 'Faster next time!', 'delighted, shouting'], ['¡Otra vez, otra vez!', 'Again, again!', 'delighted']],
    wobble: [['¡Uyuyuy!', 'Uh-oh!', 'giggling'], ['¡Wiii!', 'Wheee!', 'delighted']],
  },
  kid2: {
    yelp: [['¡Ayyy, mami!', 'Aaah, mommy!', 'screaming'], ['¡Soy un pájaro!', "I'm a bird!", 'delighted, shouting']],
    shout: [['¡No me dejen!', "Don't leave me!", 'shouting, out of breath'], ['¿Cuánto falta?', 'How far is it?', 'desperate']],
    back: [['¡Les gané!', 'I beat you all!', 'proud, out of breath'], ['Quiero ir al baño.', 'I need the toilet.', 'whining']],
    quit: [['Mejor me subo a un árbol.', "I'd rather climb a tree.", 'sulky']],
    grumble: [['¡Lo voy a acusar!', "I'm telling on you!", 'shouting']],
    wobble: [['¡Ay, ay!', 'Eek!', 'frightened'], ['¡Me caigo, me caigo!', "I'm falling, I'm falling!", 'giggling']],
  },
  // Sor Caridad has the patience of a saint, for about four seconds
  nun: {
    yelp: [['¡Jesús, María y José!', 'Jesus, Mary and Joseph!', 'screaming'], ['¡Condenadooo!', 'Damn youuu!', 'screaming, furious']],
    shout: [['¡Que Dios lo frene, porque usted no frena!', "May God stop you, because you won't!", 'shouting, out of breath'], ['¡Pare, bestia! ¡Por favor!', 'Stop, you beast! Please!', 'shouting, then suddenly polite']],
    back: [['Milagro.', 'A miracle.', 'dry, out of breath'], ['Lo perdono. Por ahora.', 'I forgive you. For now.', 'sweet, threatening']],
    quit: [['Me voy en procesión.', "I'll go by procession.", 'dignified']],
    grumble: [['¡Carajo! … Perdón, Señor.', 'Damn it! … Sorry, Lord.', 'shouting, furious, then suddenly meek'], ['¡Estúpido! … Con todo respeto.', 'Stupid! … With all due respect.', 'shouting, furious, then sweet']],
    wobble: [['¡Virgen santísima!', 'Holy Mother!', 'alarmed'], ['¡Maldito camión! … Perdón.', 'Damn truck! … Sorry.', 'furious, then meek']],
  },
};

/* ---------- conversations: [who, Spanish, English, how] ---------- */
// who = a rider type, 'driver', or several types split by | (whoever is on board takes the line)
export const TALKS = {
  calm: [
    [['nun', 'Hice voto de silencio. Usted me lo quitó.', 'I took a vow of silence. You broke it.', 'dry, sarcastic']],
    [['driver', '¿Va cómoda, hermana?', 'Comfortable, Sister?', 'shouting, cheerful'], ['nun', 'El purgatorio tiene mejores asientos.', 'Purgatory has better seats.', 'dry, sarcastic']],
    [['nun', 'San Cristóbal se bajó hace rato.', 'Saint Christopher got off a while ago.', 'dry, sarcastic']],
    [['nun', '¿Usted se confiesa, hijo?', 'Do you go to confession, my son?', 'sweet'], ['driver', '¡Los domingos!', 'On Sundays!', 'shouting, proud'], ['nun', 'Vaya a diario.', 'Go daily.', 'icy']],
    [['nun', 'Recé por este camión. No funcionó.', "I prayed for this truck. It didn't work.", 'deadpan']],
    [['dona', 'Ayer fue peor.', 'Yesterday was worse.', 'deadpan'], ['driver', 'Ayer había menos lodo.', 'Yesterday there was less mud.', 'cheerful, defensive']],
    [['farmer', 'Antes íbamos en el techo.', 'We used to ride on the roof.', 'nostalgic'], ['kid', '¿Puedo?', 'Can I?', 'excited'], ['mother', 'No.', 'No.', 'firm']],
    [['man', '¿Y el cinturón?', 'Where is the seat belt?', 'curious'], ['driver', '¡Agárrese del vecino!', 'Hold on to your neighbour!', 'shouting, cheerful']],
    [['kid', '¿Ya llegamos?', 'Are we there yet?', 'whining'], ['driver', '¡No!', 'No!', 'shouting'], ['kid', '¿Y ahora?', 'How about now?', 'mischievous'], ['driver', '¡Te bajo!', "I'll put you out!", 'shouting, exasperated']],
    [['girl', 'No hay señal.', 'No signal.', 'annoyed'], ['boy', 'No hay camino.', 'No road, either.', 'deadpan']],
    [['mother', 'Por fin se durmió.', 'Finally asleep.', 'whispering, relieved'], ['driver', '¡¿Quién se durmió?!', 'WHO FELL ASLEEP?!', 'shouting very loudly'], ['mother', 'Ya nadie.', 'Nobody, now.', 'defeated']],
    [['farmer', 'El chofer es mi primo.', 'The driver is my cousin.', 'proud'], ['woman|man', 'Ah. Con razón.', 'Ah. That explains it.', 'deadpan']],
    [['woman', 'Cuidado con los tomates.', 'Mind the tomatoes.', 'worried'], ['man', '¿Cuáles tomates?', 'What tomatoes?', 'guilty, mouth full']],
    [['boy', 'Miren, sin manos.', 'Look, no hands.', 'showing off'], ['driver', '¡Yo también!', 'Me too!', 'shouting, delighted'], ['dona', '¡Las manos en el timón!', 'Hands on the wheel!', 'shouting, horrified']],
    [['man', 'Primera clase va adelante.', 'First class is up front.', 'sarcastic'], ['driver', '¡Aquí tampoco hay asiento!', 'No seat up here either!', 'shouting, cheerful']],
    [['dona', '¿Usted tiene licencia?', 'Do you have a licence?', 'suspicious, loud'], ['driver', '¡Claro! ¡De pescar!', 'Of course! For fishing!', 'shouting, proud']],
    [['woman', '¿Y los frenos?', 'How are the brakes?', 'worried'], ['driver', '¡Los frenos son ustedes!', 'You ARE the brakes!', 'shouting, laughing']],
    [['girl', '¿Cuántos caben aquí?', 'How many fit in here?', 'squashed, annoyed'], ['driver', '¡Uno más!', 'One more!', 'shouting, cheerful']],
    [['kid2', 'Quiero ir al baño.', 'I need the toilet.', 'whining'], ['driver', '¡En el próximo pueblo!', 'Next town!', 'shouting'], ['kid2', '¿Cuánto falta?', 'How far is it?', 'desperate'], ['driver', '¡No pregunte!', "Don't ask!", 'shouting']],
    [['dona', '¡Más despacio!', 'Slower!', 'shouting'], ['farmer', '¡Más rápido, que me duermo!', "Faster, I'm falling asleep!", 'shouting'], ['driver', '¡Pónganse de acuerdo!', 'Make up your minds!', 'shouting, exasperated']],
    [['driver', '¿Todos bien allá atrás?', 'Everybody all right back there?', 'shouting, cheerful'], ['man', 'Defina bien.', 'Define all right.', 'deadpan']],
    [['driver', '¡Este carro es casi nuevo!', 'This truck is almost new!', 'shouting, proud'], ['farmer', 'Lo compró mi abuelo.', 'My grandfather bought it.', 'deadpan']],
    [['driver', '¡Yo conozco este camino!', 'I know this road!', 'shouting, proud'], ['girl', '¿Y él a usted?', 'Does it know you?', 'sarcastic']],
    [['boy', '¿Qué es ese ruido?', "What's that noise?", 'worried'], ['driver', '¿Cuál de todos?', 'Which one?', 'shouting, cheerful']],
  ],
  leave: [
    [['driver', '¡No se caigan!', "Don't fall off!", 'shouting, cheerful'], ['dona', '¡Pues no nos bote!', "Then don't throw us off!", 'shouting']],
    [['driver', '¡Agárrense bien!', 'Hold on tight!', 'shouting'], ['man', '¿De qué?', 'To what?', 'worried']],
    [['driver', '¡Asegúrense!', 'Hold on to something!', 'shouting'], ['girl', '¿Con qué?', 'With what?', 'sarcastic']],
  ],
  hairpin: [
    [['driver', '¡Curva! ¡Agárrense bien!', 'Bend! Hold on tight!', 'shouting']],
    [['driver', '¡Todos para la izquierda!', 'Everybody to the left!', 'shouting'], ['farmer', '¿La suya o la mía?', 'Yours or mine?', 'confused, shouting']],
    [['driver', '¡Inclínense, inclínense!', 'Lean, lean!', 'shouting, panicked']],
    [['driver', '¡No miren para abajo!', "Don't look down!", 'shouting'], ['kid', '¡Ya miré!', 'I looked!', 'thrilled']],
    [['driver', '¡Cierren los ojos! ¡Yo también!', "Close your eyes! I'm closing mine!", 'shouting, panicked']],
  ],
  fast: [
    [['nun', '¡Más despacio, animal! … Hijo mío.', 'Slow down, you animal! … My son.', 'shouting, furious, then sweet']],
    [['nun', '¡Quiero ir al cielo, pero no hoy!', 'I want to go to heaven, but not today!', 'shouting, frightened'], ['driver', '¡Ya casi llegamos!', "We're almost there!", 'shouting, cheerful']],
    [['dona', '¡Baje la velocidad!', 'Slow down!', 'shouting, furious'], ['driver', '¡No me deja el freno!', "The brake won't let me!", 'shouting, panicked']],
    [['driver', '¡Asegúrense, que vamos volando!', "Hold on, we're flying!", 'shouting, thrilled']],
    [['driver', '¡No se caigan, que no paro!', "Don't fall off, I'm not stopping!", 'shouting']],
  ],
  downhill: [
    [['driver', '¡Bajada! ¡Recen!', 'Downhill! Pray!', 'shouting'], ['dona', 'Ya empecé.', 'Already started.', 'deadpan']],
    [['driver', '¡Agárrense, que aquí no hay freno!', 'Hold on, no brakes here!', 'shouting, panicked']],
  ],
  fall: [
    [['girl|man', 'Más campo.', 'More room.', 'satisfied']],
    [['woman|boy', '¿Quién era?', 'Who was that?', 'curious'], ['farmer|dona', 'Uno que me debía pisto.', 'Someone who owed me money.', 'deadpan']],
    [['driver', '¡¿Quién se cayó?!', 'WHO FELL OFF?!', 'shouting, alarmed'], ['man|girl', '¡Nadie importante!', 'Nobody important!', 'shouting back']],
    [['driver', '¡Les dije que no se cayeran!', 'I told you not to fall off!', 'shouting, exasperated']],
    [['driver', '¡No hay reembolso!', 'No refunds!', 'shouting']],
    [['dona', 'No se agarró.', "Didn't hold on.", 'deadpan, disapproving']],
    [['boy|woman', 'Dejó el almuerzo.', 'They left their lunch.', 'noticing'], ['farmer|man', 'Mío.', 'Mine.', 'quick']],
    [['kid', '¡Yo también quiero!', 'My turn!', 'excited']],
    [['driver', '¡Eso no era parada!', "That wasn't a stop!", 'shouting']],
    [['driver', '¿Cuántos éramos?', 'How many were we?', 'shouting, worried']],
    [['farmer', 'Se bajó sin avisar.', 'Got off without a word.', 'deadpan']],
    [['kid|kid2', '¡Dejó un zapato!', 'They left a shoe!', 'thrilled, shouting']],
  ],
  empty: [
    [['driver', '¿Hola? ¿Hay alguien?', 'Hello? Anybody there?', 'worried, shouting']],
    [['driver', '¡Qué liviano anda hoy!', 'It feels so light today!', 'shouting, delighted, unaware']],
    [['driver', '¿Todos bien allá atrás?', 'Everybody all right back there?', 'shouting, cheerful']],
  ],
  back: [
    [['driver', '¡Eso cuenta como otro pasaje!', 'That counts as another fare!', 'shouting, cheerful']],
    [['driver', '¡Bienvenidos a bordo, otra vez!', 'Welcome aboard, again!', 'shouting, cheerful, like a flight attendant']],
    [['girl|man', '¿Trajo algo?', 'Did you bring us anything?', 'curious, casual']],
    [['dona', 'Ya habíamos alquilado su lugar.', 'We had already rented out your spot.', 'deadpan']],
    [['driver', '¡Eso sí es un cliente fiel!', "Now that's a loyal customer!", 'shouting, proud']],
  ],
  chase: [
    [['driver', '¡Súbase, súbase, que no paro!', "Get in, get in, I'm not stopping!", 'shouting']],
    [['girl|boy', '¡Pare, que viene corriendo!', "Stop, they're running after us!", 'shouting'], ['driver', '¡Buen ejercicio!', 'Good exercise!', 'shouting, cheerful']],
    [['driver', '¡Corra, corra, que ya llega!', 'Run, run, you can make it!', 'shouting, encouraging']],
  ],
  bridge: [
    [['nun', 'Si se cae, lo excomulgo.', "If it collapses, I'm excommunicating you.", 'threatening, calm']],
    [['man', 'Este puente lo hizo mi tío.', 'My uncle built this bridge.', 'proud'], ['woman|girl', '¿El carpintero?', 'The carpenter?', 'hopeful'], ['man', 'El otro.', 'The other one.', 'embarrassed']],
    [['driver', '¡Nadie respire!', 'Nobody breathe!', 'loud whisper, tense']],
    [['woman', 'Faltan tablas.', 'There are planks missing.', 'worried'], ['driver', '¡Las importantes no!', 'Not the important ones!', 'shouting, cheerful']],
    [['dona', 'Padre nuestro que estás en el cielo…', 'Our Father who art in heaven…', 'praying quickly, frightened']],
    [['driver', '¡Con cariño, que el puente es prestado!', 'Gently, this bridge is borrowed!', 'shouting'], ['man', '¿De quién?', 'From whom?', 'worried']],
  ],
  mudhole: [
    [['nun', '¡Acabo de lavar el hábito!', 'I just washed this habit!', 'furious']],
    [['girl', 'Spa gratis.', 'Free spa day.', 'sarcastic']],
    [['woman|man', 'Yo venía de blanco.', 'I was wearing white.', 'sad']],
    [['driver', '¡Todo bajo control!', 'Everything under control!', 'shouting, unconvincing'], ['boy|girl', '¿De quién?', 'Whose?', 'sarcastic']],
    [['driver', '¡Lodo! ¡Cierren la boca!', 'Mud! Close your mouths!', 'shouting']],
  ],
  rain: [
    [['girl|man', 'Cierren la ventana.', 'Close the window.', 'annoyed'], ['boy|woman', '¿Cuál ventana?', 'What window?', 'deadpan']],
    [['driver', '¡Lavado gratis!', 'Free wash!', 'shouting, delighted'], ['woman', 'Ya me bañé hoy.', 'I already showered today.', 'annoyed']],
    [['farmer', 'Bueno para el café.', 'Good for the coffee.', 'content']],
  ],
  air: [
    [['nun', 'Por un momento vi a San Pedro.', 'For a moment I saw Saint Peter.', 'shaken']],
    [['kid', '¡Otra vez, otra vez!', 'Again, again!', 'delighted']],
    [['man|woman', 'Dejé el estómago atrás.', 'I left my stomach back there.', 'nauseous']],
    [['driver', '¿Vieron eso?', 'Did you see that?', 'shouting, proud'], ['dona', 'Eso no se hace.', 'We do not do that.', 'stern']],
  ],
  tilt: [
    [['nun', '¡Bruto, bestia, burro! … Amén.', 'Brute, beast, donkey! … Amen.', 'shouting, furious, then serene']],
    [['driver', '¡Estaba calculado!', 'That was calculated!', 'shouting, breathless'], ['girl|man', '¿En qué?', 'By what?', 'furious']],
    [['woman|boy', '¿Ese era el barranco?', 'Was that the cliff?', 'terrified'], ['farmer|dona', 'No mire.', "Don't look.", 'calm']],
  ],
  recover: [
    [['driver', '¡Parqueo profesional!', 'Professional parking!', 'shouting, breathless, proud'], ['girl|dona', '¿De costado?', 'Sideways?', 'sarcastic']],
    [['farmer', 'Para esto trajimos el burro.', 'This is what the donkey is for.', 'deadpan'], ['driver', '¿Cuál burro?', 'What donkey?', 'shouting, confused'], ['farmer', 'Ah, cierto.', 'Ah. True.', 'deadpan']],
    [['driver', '¡El camino se movió!', 'The road moved!', 'shouting, defensive']],
    [['driver', '¡Empujen, pues!', 'Push, then!', 'shouting'], ['man', 'Pagué por ir, no por empujar.', 'I paid to ride, not to push.', 'indignant']],
    [['driver', '¡Aquí no pasó nada!', 'Nothing happened here!', 'shouting, breathless']],
  ],
  // good driving: they can hardly believe it either
  cheer: [
    [['nun', 'Eso fue un milagro. No lo repita.', 'That was a miracle. Do not repeat it.', 'dry, shaken']],
    [['farmer', 'Miren, sí sabe manejar.', 'Look at that, he can drive.', 'surprised'], ['driver', '¡Yo también me asusté!', 'I was scared too!', 'shouting, thrilled']],
    [['man|boy', '¡Aplausos para el chofer!', 'Applause for the driver!', 'shouting, delighted']],
    [['dona', 'Le voy a contar a su mamá. Algo bueno.', "I'm telling your mother. Something nice.", 'grudging, proud']],
    [['driver', '¿Vieron? ¡Un artista!', 'Did you see that? An artist!', 'shouting, very proud'], ['girl', 'Mire al frente, artista.', 'Eyes on the road, artist.', 'sarcastic, nervous']],
  ],
  brake: [
    [['man|woman', '¡Mire, sí hay freno!', 'Look, there ARE brakes!', 'surprised, shouting']],
    [['dona', '¡Avise, pues!', 'Give us some warning!', 'shouting, furious']],
    [['driver', '¡Era una prueba!', 'That was a test!', 'shouting, unconvincing'], ['girl|boy', '¿De qué?', 'Of what?', 'annoyed']],
  ],
  reverse: [
    [['driver', '¡Para atrás también es camino!', 'Backwards is also a road!', 'shouting, cheerful'], ['farmer', 'Así llegamos a ayer.', "We'll arrive yesterday.", 'deadpan']],
    [['kid|kid2', '¿Ya nos devolvemos?', 'Are we going home?', 'hopeful']],
    [['woman|man', 'Eso ya lo vimos.', 'We have already seen this part.', 'deadpan']],
  ],
  waiting: [
    [['driver', '¡Apúrele, que me estoy enfriando!', "Hurry, I'm getting cold!", 'shouting, impatient']],
    [['kid|kid2', '¡Cinco, cuatro, tres…!', 'Five, four, three…!', 'shouting, excited']],
    [['dona', 'Parado sí maneja bien.', 'Parked, he drives very well.', 'deadpan, disapproving']],
  ],
  bridgefast: [
    [['driver', '¡Rápido, antes de que se dé cuenta!', 'Quick, before it notices!', 'shouting, thrilled']],
    [['nun', 'Abrí los ojos. Mala idea.', 'I opened my eyes. Bad idea.', 'shaken']],
    [['man', '¡Mi tío dijo despacio!', 'My uncle said slowly!', 'shouting, panicked']],
  ],
  idle: [
    [['kid|kid2', 'Yo sí me bajo.', "I'm getting off.", 'annoyed, sulky'], ['mother', 'Aquí no es.', 'Not here.', 'firm, tired']],
    [['boy|girl', '¿Se apagó?', 'Did it die?', 'worried'], ['driver', '¡Está pensando!', "It's thinking!", 'shouting, defensive']],
    [['dona', 'Rapidito, que hay misa.', 'Hurry up, there is Mass.', 'impatient']],
  ],
  bus: [
    [['girl', 'Ese bus lleva asientos.', 'That bus has seats.', 'envious'], ['farmer|dona', 'Lujos.', 'Luxury.', 'dismissive']],
    [['driver', '¡Ese bus no me gana!', "That bus won't beat me!", 'shouting, competitive'], ['mother', 'Ay, no.', 'Oh, no.', 'dread']],
  ],
  donkey: [
    [['farmer', 'Él iba primero.', 'He was here first.', 'calm']],
    [['driver', '¡Quítese, compadre!', 'Move over, my friend!', 'shouting'], ['farmer', 'Es más terco que usted.', "He's more stubborn than you.", 'amused']],
  ],
  // only once it has really happened
  donkeyhit: [
    [['driver', '¡Perdón, perdón! ¡No lo vi!', "Sorry, sorry! I didn't see you!", 'shouting, guilty'], ['kid', '¡Se enojó!', "He's mad!", 'giggling']],
  ],
  nunhit: [
    [['dona', '¡A una monja no!', 'Not a nun!', 'shouting, horrified'], ['driver', '¡Perdón, hermana!', 'Sorry, Sister!', 'shouting, guilty']],
  ],
  moto: [
    [['nun', '¡Idiota! … Dios lo bendiga.', 'Idiot! … God bless you.', 'shouting, furious, then sweet']],
    [['driver', '¡Usted venía por mi lado!', 'You were on my side!', 'shouting, defensive'], ['dona', '¡Todos son su lado!', 'Every side is your side!', 'shouting']],
    [['driver', '¡Eso se arregla con cinta!', 'A bit of tape will fix that!', 'shouting, cheerful']],
  ],
  crash: [
    [['nun', '¿Le regalaron la licencia?', 'Did your licence come free?', 'sarcastic, furious'], ['driver', '¿Cuál licencia?', 'What licence?', 'shouting, innocent']],
    [['nun', '¡Estúpido! ¡Mire el camino!', 'Stupid! Watch the road!', 'shouting, furious'], ['driver', '¡Usted mire para arriba, hermana!', 'You watch the sky, Sister!', 'shouting']],
    [['driver', '¡Eso ya estaba así!', 'It was like that already!', 'shouting, defensive'], ['farmer', 'Ya no.', 'Not any more.', 'deadpan']],
    [['dona', '¡Ponga atención!', 'Pay attention!', 'shouting, furious'], ['driver', '¡Se me atravesó!', 'It jumped in front of me!', 'shouting, defensive']],
    [['driver', '¿Alguien vio eso?', 'Did anybody see that?', 'shouting, nervous'], ['girl', 'Todos.', 'Everybody.', 'deadpan']],
  ],
  cows: [
    [['farmer', 'La vaca frena mejor.', 'The cow has better brakes.', 'deadpan']],
    [['kid|kid2', '¡Muuu!', 'Moooo!', 'delighted']],
  ],
  hens: [
    [['driver', '¡Gallinas!', 'Chickens!', 'shouting, alarmed']],
    [['woman', '¡Hoy hay sopa!', 'Soup tonight!', 'delighted'], ['kid2|kid', '¡Nooo!', 'Nooo!', 'horrified']],
    [['farmer', 'Esas son de mi suegra.', "Those are my mother-in-law's.", 'dread'], ['driver', '¡Entonces, agárrense!', 'Then hold on!', 'shouting']],
  ],
  iguana: [
    [['kid', '¡Un dinosaurio!', 'A dinosaur!', 'thrilled']],
    [['driver', '¡Quítese, lagartija!', 'Move, you lizard!', 'shouting'], ['farmer', 'Está tomando el sol.', "It's sunbathing.", 'calm']],
  ],
  nun: [
    [['driver', '¡Rece por nosotros!', 'Pray for us!', 'shouting'], ['man', 'Rece bastante.', 'Pray a lot.', 'worried']],
  ],
  bananas: [
    [['driver', '¡Ya lo oímos!', 'We heard you!', 'shouting, exasperated'], ['kid', '¡Bananas!', 'Bananas!', 'delighted, shouting']],
    [['girl', '¿Qué vende?', "What's he selling?", 'sarcastic']],
  ],
  // the driver has been leaning on it
  horn: [
    [['dona', '¡Ya lo oyeron todos!', 'Everybody heard you!', 'shouting, fed up'], ['driver', '¡Los frenos no suenan tan bonito!', "The brakes don't sound this nice!", 'shouting, proud']],
    [['nun', 'Ese pito despierta a los muertos.', 'That horn wakes the dead.', 'dry, sarcastic']],
    [['girl|boy', 'Eso no es música.', 'That is not music.', 'annoyed'], ['driver', '¡Es lo único que funciona!', "It's the only thing that works!", 'shouting, cheerful']],
    [['mother', '¡Se acababa de dormir!', 'He had just fallen asleep!', 'loud whisper, furious']],
  ],
  rockfall: [[['driver', '¡Piedras! ¡Agáchense!', 'Rocks! Duck!', 'shouting, panicked']]],
  arrive: [
    [['driver', '¡Bájense con cuidado!', 'Mind your step!', 'shouting, cheerful'], ['man|woman', '¿Ahora sí?', 'NOW you say that?', 'incredulous']],
    [['kid', '¡Otra vez!', 'Again!', ''], ['mother', 'No.', 'No.', '']],
    [['driver', '¡Llegamos, hermana!', 'We made it, Sister!', 'shouting, proud'], ['nun', 'Gracias a Dios. A usted, no.', 'Thanks be to God. Not to you.', 'dry']],
    [['driver', '¡Servidos! ¡Propinas, por favor!', 'Here we are! Tips, please!', 'shouting, proud'], ['dona', '¿Propina? ¡Rece que no lo denuncie!', "A tip? Pray I don't report you!", 'shouting, furious']],
    [['driver', '¿Todos bien allá atrás?', 'Everybody all right back there?', ''], ['man', 'Defina bien.', 'Define all right.', '']],
    [['driver', '¡Estaba calculado!', 'That was calculated!', ''], ['girl|man', '¿En qué?', 'By what?', '']],
    [['driver', '¿Alguien vio eso?', 'Did anybody see that?', ''], ['girl', 'Todos.', 'Everybody.', '']],
    [['driver', '¡Este carro es casi nuevo!', 'This truck is almost new!', ''], ['farmer', 'Lo compró mi abuelo.', 'My grandfather bought it.', '']],
    [['driver', '¡Aquí no pasó nada!', 'Nothing happened here!', '']],
  ],
};

/** Fine to shout about a grown-up who fell off, and not about a child. */
export const ABOUT_ADULTS = new Set(['¡Nadie importante!', 'Uno que me debía pisto.']);

/* ---------- before leaving: people climb on while the driver yells ---------- */
export const BOARDING = {
  call: ['driver', '¡Vamos! ¡Ya nos tenemos que ir!', "Let's go! We have to go now!", 'shouting, impatient, cheerful'],
  hurry: [
    ['driver', '¡Súbanse, súbanse, que nos vamos!', "Get on, get on, we're leaving!", 'shouting, impatient'],
    ['driver', '¡Apúrense, pues!', 'Hurry up, then!', 'shouting, impatient'],
  ],
  dona: ['dona', '¡Ya voy, ya voy! ¡No me empuje!', "I'm coming, I'm coming! Don't push me!", 'grumpy, out of breath'],
  mother: ['mother', '¡Ten cuidado!', 'Be careful!', 'shouting, alarmed'],
  farmer: ['farmer', 'Con permiso, traigo gallina.', 'Excuse me, I have a chicken.', 'polite'],
  woman: ['woman', '¡No se sienten en los tomates!', "Don't sit on the tomatoes!", 'shouting'],
  kid: ['kid', '¡Yo primero!', 'Me first!', 'excited, shouting'],
  nun: ['nun', '¿Este camión tiene seguro?', 'Is this truck insured?', 'suspicious'],
  // for the second and third time somebody climbs on in one evening
  again: {
    nun: [
      ['nun', 'Recé por este camión. No funcionó.', "I prayed for this truck. It didn't work.", 'deadpan'],
      ['nun', 'San Cristóbal se bajó hace rato.', 'Saint Christopher got off a while ago.', 'dry, sarcastic'],
    ],
  },
  man: ['man', '¡Hágame un campito!', 'Make a little room!', 'cheerful'],
  go: [
    ['driver', '¡Listos! ¡Agárrense bien!', 'Ready! Hold on tight!', 'shouting, cheerful'],
    ['driver', '¡Nos fuimos!', "And we're off!", 'shouting, thrilled'],
    ['driver', '¡Agárrense, que esto sí arrancó!', 'Hold on, it actually started!', 'shouting, amazed'],
    ['driver', '¡Última llamada!', 'Last call!', 'shouting, cheerful'],
  ],
};

/* ---------- people met on the way ---------- */
export const ROAD = {
  nun: {
    pray: [['Dios te salve, María, llena eres de gracia…', 'Hail Mary, full of grace…', 'softly praying, serene']],
    angry: [['¡Cuidado, estúpido!', 'Watch out, stupid!', 'screaming, furious, comical']],
    after: [['Perdóname, Señor.', 'Forgive me, Lord.', 'suddenly sweet and serene'], ['Que Dios lo perdone. ¡Yo no!', "May God forgive you. I won't!", 'sweet, then furious']],
  },
  vendor: {
    call: [['¡Bananas!', 'Bananas!', 'street vendor shouting'], ['¡Bananas, bananas, bananas!', 'Bananas, bananas, bananas!', 'street vendor shouting quickly'], ['¡Lleve sus bananas!', 'Get your bananas!', 'street vendor shouting']],
    hit: [['¡Mis bananas!', 'My bananas!', 'screaming, heartbroken']],
    after: [['¡Bananas en oferta! ¡Un poquito golpeadas!', 'Bananas on sale! Slightly bruised!', 'street vendor shouting, undefeated']],
  },
  cowman: {
    dodge: [['¡Despacio, que está nerviosa!', "Slow down, she's nervous!", 'shouting, alarmed']],
    pass: [['¡Vamos, Paloma, no les hagas caso!', 'Come on, Paloma, ignore them!', 'cheerful, calling']],
    hit: [['¡Con la Paloma no!', 'Not Paloma!', 'screaming, outraged'], ['¡Esa vaca vale más que su camión!', 'That cow is worth more than your truck!', 'shouting, furious']],
  },
  biker: {
    crash: [['¡Mi moto!', 'My bike!', 'screaming'], ['¡Aaaay!', 'Aaaah!', 'screaming']],
    after: [['¡Era prestada!', 'It was borrowed!', 'shouting, desperate'], ['¡Estoy bien! ¡Pero usted no maneja!', "I'm fine! But you can't drive!", 'shouting, furious'], ['¡La acababa de pagar!', 'I had just paid it off!', 'shouting, heartbroken']],
  },
  carter: {
    hit: [['¡Oiga, hay fila!', 'Hey, there is a queue!', 'shouting, annoyed'], ['¡Un caballo, y corre más que usted!', "One horse, and it's faster than you!", 'shouting']],
  },
  walkerM: {
    dodge: [['¡Eh, tranquilo!', 'Hey, easy!', 'shouting, alarmed'], ['¡Ay, bruto!', 'Oh, you brute!', 'shouting'], ['¡Por aquí se camina!', 'People walk here!', 'shouting, indignant']],
  },
  walkerF: {
    dodge: [['¡Jesús!', 'Jesus!', 'shouting, frightened'], ['¡Despacio, pues!', 'Slow down, then!', 'shouting'], ['¡Loco!', 'Madman!', 'shouting, furious']],
  },
};

/** Clip name for a line: speaker plus the words, so a line and its recording can never drift apart. */
export const clipId = (who, es) =>
  `${who}-${es
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)}`;

/** Every line anyone needs recorded, by speaker, without repeats. */
export function allLines() {
  const out = {};
  const seen = new Set();
  const add = (who, [es, en, how]) => {
    const id = clipId(who, es);
    if (seen.has(id)) return;
    seen.add(id);
    (out[who] ||= []).push({ id, es, en, how });
  };
  for (const who in BOARDING) if (who !== 'again') for (const l of who === 'hurry' || who === 'go' ? BOARDING[who] : [BOARDING[who]]) add(l[0], l.slice(1));
  for (const kind in TALKS) for (const talk of TALKS[kind]) for (const [who, ...l] of talk) for (const w of who.split('|')) add(w, l);
  for (const set of [SOLO, ROAD]) for (const who in set) for (const k in set[who]) for (const l of set[who][k]) add(who, l);
  return out;
}
