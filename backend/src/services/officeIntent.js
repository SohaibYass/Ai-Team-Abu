// Match requests to repeat what happened before matching actions. In particular,
// "اتصلت بلين" contains the letters of "اتصل" but describes the past.
function asksAboutLeen(text){
  return /(?:شو|ايش|ماذا) (?:قالت|حكت|خبرت|جاوبت|ردت)|لين (?:شو )?(?:قالت|حكت|خبرت|جاوبت|ردت)/u.test(text)
    || /(?:دقيت|سالت|اتصلت|حكيت).{0,24}لين|(?:جواب|رد|حكي) لين/u.test(text)
    || /\b(?:what (?:did |had |has )?(?:she|leen|lean|lynn) (?:say|said|tell|told|answer)|(?:leens|leans|her) (?:answer|reply))\b/u.test(text)
    || /\b(?:(?:you|we) (?:already )?(?:called|asked)|(?:did|didnt) you (?:already )?(?:call|ask|hear)|have you (?:already )?(?:called|asked)) (?:leen|lean|lynn|her)\b/u.test(text);
}

function missedReply(text){
  return /(?:ما|مش|ماني) (?:عم )?(?:سمعت|سامع|فهمت|لحقت اسمع)|(?:شو|ايش|ماذا) (?:قلت|حكيت|عم تقول|كنت عم تقول|خبرتني)/u.test(text)
    || /(?:^| )(?:عيد|تعيد|كرر|تكرر|كمل)(?:لي|ها)?(?: |$)/u.test(text)
    || /\b(?:repeat|say (?:that|it) again|tell me again|go on|continue|what did you say|come again)\b/u.test(text)
    || /\b(?:didnt|did not|couldnt|could not|cant|cannot) (?:quite )?(?:hear|catch|understand)\b/u.test(text);
}

function invitesLeen(text){
  return /(?:^| )و?(?:دق|اسال|جيب|وصل|نادي|احكي|اتصل|حكيني|سمعني|تدق|تتصل|تسال|عيد الاتصال) .{0,22}(?:لين|leen|lean)(?: |$)/u.test(text)
    || /(?:^| )و?دقل?لين(?: |$)/u.test(text)
    || /\b(?:call|ask|speak to|talk to|connect)(?: again)? (?:with |to )?(?:lean|leen|lynn)\b/u.test(text);
}

// Only handle clear requests locally. Leave other questions to the conversation.
export function officeIntent(transcript,hasBriefing=false){
  const text=(transcript||'').normalize('NFKD').toLowerCase()
    .replace(/[\p{M}ـ'’]/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  if(!text)return 'reply';
  const negative=/(?:ما |لا |بلا |بدون |من دون )(?:ترجع |تعود |بدي ياك )?(?:تدق|تسال|تحكي|تتصل|تجيب|لين|تراجع|تعيد الاتصال)|(?:dont|do not|without|no need to) (?:call|ask|contact|check|leen)/u.test(text);
  if(asksAboutLeen(text))return 'recall';
  const invite=invitesLeen(text);
  const again=/(?:من جديد|مر[ةه] (?:تاني[ةه]|ثاني[ةه]|كمان)|كمان مر[ةه]|ارجع|رجاع|عيد الاتصال|\bagain\b|\bonce more\b)/u.test(text);
  const refresh=/(?:^| )(?:شيك|راجع|تاكد|تتاكد|شوف|افحص|check|recheck|refresh|verify)(?: |$)/u.test(text);
  if(!negative&&again&&(invite||hasBriefing&&/(?:دقلها|اتصل فيها|اسالها|\b(?:call|ask) her\b)/u.test(text)))return 'leen';
  if(missedReply(text))return 'repeat';
  if(negative)return 'private';
  if(invite)return 'leen';
  if(hasBriefing){
    if(/^(?:مع|معك|معك معك|الو|ايه|اه|yeah|ok|okay)$/u.test(text))return 'ack';
    if(again&&refresh&&/(?:لين|\b(?:leen|lean|her)\b)/u.test(text))return 'leen';
    if(/^(?:(?:can|could|would) you )?(?:tell me|say it|خبرني|قللي|قلي)(?: please)?$/u.test(text))return 'repeat';
    // A follow-up about a date already heard must not launch another review.
    if(!refresh)return 'reply';
  }
  if(/الاسبوع (?:الجاي|القادم|الماضي)|(?:next|last) week/u.test(text))return 'reply';
  const week=/(?:هالاسبوع|هيدا الاسبوع|هذا الاسبوع|الاسبوع هيدا|هال اسبوع|this week|for the week)/u.test(text);
  const schedule=/(?:شو (?:في|عنا|عندي|عندنا|عاملين|لازم|ناطرنا|ناطرني)|ايش عند|ماذا لدينا|شوف|شيك|راجع|مواعيد|جدول|روزنام|رزنام|دورات|كورسات|برنامج|اولوي|كالندر|what.*(?:have|got|on|planned|doing|happening)|check|schedule|calendar|classes|courses|plans|coming up|priorit)/u.test(text);
  if(week&&schedule)return 'week';
  if(hasBriefing&&again&&refresh)return 'schedule';
  if(/(?:شو|ايش|راجع|شيك|شوف|عطيني|خبرني).{0,28}(?:جدول|مواعيد|روزنام|رزنام|كالندر|دورات|كورسات|الجمعة|السبت)|(?:check|whats|what is|show|read|review).{0,24}\b(?:calendar|schedule|classes|courses)\b/u.test(text))return 'schedule';
  if(/^(?:(?:يا|و|اهلا|اهلين|مرحبا|هلا|صباح الخير|مسا الخير|نديم|نضيم|كيفك|كيف حالك|شو اخبارك|شو في ما في|شو عم (?:بتعمل|تعمل|تساوي)|شو بتعمل|شو عامل|كيف الامور|hi|hey|hello|and|so|nadim|nadeem|how are you(?: doing)?|hows it going|what are you doing|what are you up to|whats up|today|هلأ|هلق)(?: |$))+$/u.test(text.replace(/وشو/g,'و شو')))return 'greeting';
  return 'reply';
}
