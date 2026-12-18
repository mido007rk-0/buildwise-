function showResult(id,html){
 const el=document.getElementById(id);
 if(!el)return;
 const parsed=new DOMParser().parseFromString(String(html),'text/html');
 const allowed=new Set(['H3','DIV','P','SPAN','B','UL','OL','LI']);
 function safeNode(node){
  if(node.nodeType===Node.TEXT_NODE)return document.createTextNode(node.textContent||'');
  if(node.nodeType!==Node.ELEMENT_NODE)return document.createDocumentFragment();
  if(!allowed.has(node.tagName)){
   const fragment=document.createDocumentFragment();
   node.childNodes.forEach(child=>fragment.appendChild(safeNode(child)));
   return fragment;
  }
  const clean=document.createElement(node.tagName.toLowerCase());
  const className=node.getAttribute('class');
  if(className&&/^[a-zA-Z0-9 _-]{1,80}$/.test(className))clean.className=className;
  node.childNodes.forEach(child=>clean.appendChild(safeNode(child)));
  return clean;
 }
 const fragment=document.createDocumentFragment();
 parsed.body.childNodes.forEach(node=>fragment.appendChild(safeNode(node)));
 el.replaceChildren(fragment);
 el.classList.remove('hidden');
}
function formatDA(n){return Number(n).toLocaleString('fr-FR')+' DA';}
function buildPC(){
 const budget=Number(document.getElementById('budget').value), usage=document.getElementById('usage').value, res=document.getElementById('resolution').value, priority=document.getElementById('priority').value;
 if(!Number.isFinite(budget)||budget<=0){showResult('builderResult','<h3>Budget invalide</h3><p>Entre un budget supérieur à zéro.</p>');return;}
 let cpu='Processeur polyvalent récent',gpu='Carte graphique adaptée à la résolution',ram='16 Go minimum, 32 Go utiles pour la création',storage='SSD NVMe 1 To si le budget le permet';
 if(usage==='study'){gpu='Graphismes intégrés ou carte graphique simple selon les logiciels';ram='16 Go de RAM';}
 if(usage==='creation'){cpu='Processeur avec plusieurs cœurs performants';gpu='Carte graphique adaptée aux logiciels utilisés';ram='32 Go de RAM recommandés si le budget le permet';storage='SSD NVMe 1 To ou plus';}
 if(res==='1440p'){gpu='Carte graphique plus performante, adaptée au 1440p';}
 if(res==='4K'){gpu='Carte graphique haut de gamme : vérifie des benchmarks 4K avant achat';}
 let pr=priority==='fps'?'Priorité : carte graphique et processeur équilibrés, écran à fréquence élevée.':priority==='quiet'?'Priorité : boîtier bien ventilé, refroidissement de qualité et composants à consommation raisonnable.':priority==='upgrade'?'Priorité : carte mère évolutive, alimentation de qualité et marge pour de futurs composants.':'Priorité : répartir le budget entre GPU, CPU, RAM, SSD, alimentation et boîtier.';
 showResult('builderResult',`<h3>Orientation de ta configuration</h3><div class="price">${formatDA(budget)}</div><p><span class="tag">${usage==='gaming'?'Gaming':usage==='study'?'Études':usage==='creation'?'Création':'Mixte'}</span><span class="tag">${res}</span></p><div class="component"><b>Processeur</b><span>${cpu}</span></div><div class="component"><b>Carte graphique</b><span>${gpu}</span></div><div class="component"><b>Mémoire RAM</b><span>${ram}</span></div><div class="component"><b>Stockage</b><span>${storage}</span></div><p>${pr}</p><p class="note">Ce sont des priorités, pas une liste de pièces ni un devis. Avant l'achat, il faudra vérifier les prix algériens, le socket CPU, le type de RAM, l'alimentation et les dimensions du boîtier.</p>`);
}
function comparePC(){
 const pa=Number(document.getElementById('priceA').value),pb=Number(document.getElementById('priceB').value),ga=Number(document.getElementById('gpuA').value),gb=Number(document.getElementById('gpuB').value),ca=Number(document.getElementById('cpuA').value),cb=Number(document.getElementById('cpuB').value);
 if(pa<=0||pb<=0){showResult('compareResult','<h3>Prix invalide</h3><p>Entre deux prix supérieurs à zéro.</p>');return;}
 const sa=(ga*0.7+ca*0.3)/pa,sb=(gb*0.7+cb*0.3)/pb,w=sa>sb?'A':sb>sa?'B':'A et B sont équivalentes selon ce modèle';
 showResult('compareResult',`<h3>Comparaison indicative</h3><p>Configuration A : <b>${formatDA(pa)}</b> · score simplifié ${(sa*100000).toFixed(2)}</p><p>Configuration B : <b>${formatDA(pb)}</b> · score simplifié ${(sb*100000).toFixed(2)}</p><p><b>Selon ce modèle simplifié :</b> ${w==='A et B sont équivalentes selon ce modèle'?w:'la configuration '+w+' a le meilleur score prix/composants.'}</p><p class="note">Le classement change selon les jeux et logiciels. Remplace les catégories par des modèles exacts et des benchmarks vérifiés avant d'en tirer une conclusion.</p>`);
}
function upgradePlan(){
 const b=Number(document.getElementById('upgradeBudget').value),l=document.getElementById('limitation').value;if(b<=0){showResult('upgradeResult','<h3>Budget invalide</h3><p>Entre un budget positif.</p>');return;}
 const data={gpu:['1. Vérifie l’usage GPU en jeu et la résolution.','Compare les cartes graphiques qui rentrent dans ton budget.','Vérifie la puissance et les connecteurs de l’alimentation.'],ram:['Vérifie la consommation RAM dans le Gestionnaire des tâches.','Vérifie les barrettes installées, les slots disponibles et la compatibilité.','Compare un kit compatible plutôt que d’acheter au hasard.'],storage:['Vérifie l’espace libre et le type de disque.','Priorise un SSD si le PC utilise encore un HDD comme disque système.','Vérifie le format et l’interface compatibles.'],cpu:['Vérifie si le CPU reste saturé pendant les tâches concernées.','Consulte la liste de compatibilité CPU de la carte mère et le BIOS.','Compare le gain attendu avant d’acheter.'],unknown:['Observe les usages CPU, GPU, RAM et disque pendant le problème.','Vérifie les températures et les tâches en arrière-plan.','N’achète rien avant d’avoir identifié la limitation.']};
 showResult('upgradeResult',`<h3>Plan d'upgrade avec ${formatDA(b)}</h3><ul>${data[l].map(x=>'<li>'+x+'</li>').join('')}</ul><p class="note">Garde une réserve pour les frais imprévus. Ces étapes n'incluent pas de prix de pièces en direct.</p>`);
}
function estimateFPS(){
 const game=document.getElementById('game').value,gpu=document.getElementById('fpsGpu').value,res=document.getElementById('fpsRes').value,set=document.getElementById('settings').value;
 const tips=[];
 if(res==='1440p')tips.push('Le 1440p demande davantage de puissance GPU que le 1080p.');
 if(res==='4K')tips.push('Le 4K augmente fortement la charge graphique.');
 if(set==='high')tips.push('Les réglages élevés peuvent réduire les FPS, surtout avec ray tracing.');
 if(set==='low')tips.push('Les réglages compétitifs peuvent augmenter les FPS, mais le CPU peut devenir la limite.');
 if(gpu==='entry')tips.push('Avec un GPU d’entrée de gamme, envisage des réglages faibles ou moyens selon le jeu.');
 if(gpu==='high')tips.push('Un GPU haut de gamme aide, mais le processeur et les paramètres comptent aussi.');
 tips.push('Pour chiffrer les FPS, il faut un benchmark du modèle exact de GPU, du CPU, du jeu, de la résolution et des réglages.');
 showResult('fpsResult',`<h3>Facteurs pour ${game}</h3><p>Profil sélectionné : ${gpu==='entry'?'GPU entrée de gamme':gpu==='mid'?'GPU milieu de gamme':'GPU haut de gamme'} · ${res} · ${set==='low'?'faible/compétitif':set==='medium'?'moyen':'élevé/ultra'}.</p><ul>${tips.map(t=>'<li>'+t+'</li>').join('')}</ul><p class="note">BuildWise n'affiche volontairement pas de nombre de FPS non vérifié.</p>`);
}
function explainBottleneck(){
 const u=document.getElementById('bnUse').value,p=document.getElementById('bnPart').value;
 const d={gpu:'Si le GPU est souvent proche de 95–100 % pendant le jeu, la limite peut être graphique. Baisser la résolution ou les effets permet de tester cette hypothèse.',cpu:'Si un ou plusieurs cœurs CPU sont saturés alors que le GPU n’est pas pleinement utilisé, le processeur ou le moteur du jeu peut limiter les FPS.',ram:'Une RAM presque pleine peut provoquer des ralentissements lorsque le système utilise le fichier d’échange. Vérifie les applications ouvertes et la capacité installée.',disk:'Une activité disque élevée peut accompagner les chargements ou les saccades. Vérifie l’espace libre, l’état du disque et les applications qui y accèdent.',none:'Mesure CPU, GPU, RAM et disque pendant le problème avec le Gestionnaire des tâches ou un outil de monitoring fiable.'};
 showResult('bnResult',`<h3>Interprétation</h3><p>${d[p]}</p><p>${u==='gaming'?'En jeu, compare aussi les FPS et les frametimes.':u==='render'?'En rendu, le composant limitant dépend du logiciel et du moteur de rendu.':'En multitâche, surveille surtout la RAM, le CPU et l’activité disque.'}</p><p class="note">Un bottleneck dépend de la tâche et des réglages. Il n’existe pas de pourcentage universel fiable pour chaque duo CPU/GPU.</p>`);
}
function diagnose(){
 const s=document.getElementById('symptom').value,w=document.getElementById('when').value;
 const d={fps:['Vérifie les températures CPU/GPU et leur utilisation pendant le jeu.','Mets à jour les pilotes depuis les sites officiels.','Teste un réglage graphique plus bas et ferme les applications inutiles.'],heat:['Vérifie que les entrées/sorties d’air ne sont pas bloquées.','Observe les températures au repos et en charge avec un outil fiable.','Nettoyage interne : éteins et débranche le PC ; si tu n’es pas sûr, demande de l’aide.'],slow:['Désactive seulement les applications de démarrage inutiles.','Vérifie l’espace libre du disque et les mises à jour.','Analyse les processus gourmands dans le Gestionnaire des tâches.'],noise:['Identifie si le bruit vient d’un ventilateur ou d’un disque.','Vérifie la poussière et les câbles proches des ventilateurs, PC éteint et débranché.','Un bruit de grincement ou de cliquetis persistant mérite une inspection.'],crash:['Note le code d’erreur et le moment où le crash arrive.','Installe les mises à jour système et pilotes depuis les sources officielles.','Si le problème a commencé après un changement matériel, vérifie les branchements et la stabilité.'],wifi:['Redémarre le routeur et le PC.','Vérifie le mode avion, le pilote Wi-Fi et teste un autre réseau.','Compare le Wi-Fi et Ethernet pour isoler la source du problème.']};
 showResult('doctorResult',`<h3>Checklist de dépannage</h3><p><span class="tag">Symptôme choisi</span><span class="tag">${w}</span></p><ol>${d[s].map(x=>'<li>'+x+'</li>').join('')}</ol><p class="note">Ne démonte pas un appareil branché. Évite de modifier les tensions ou le BIOS sans comprendre les conséquences.</p>`);
}
function goalMatch(){
 const b=Number(document.getElementById('goalBudget').value),u=document.getElementById('goalUse').value,r=document.getElementById('goalRes').value,f=document.getElementById('goalFps').value;
 if(b<=0){showResult('goalResult','<h3>Budget invalide</h3><p>Entre un budget positif.</p>');return;}
 let priorities=u==='esport'?['Privilégie un processeur solide pour les FPS élevés.','Une carte graphique adaptée et un écran à fréquence élevée comptent.']:u==='aaa'?['Priorise la carte graphique pour les jeux récents.','Vérifie les benchmarks du jeu et les réglages visés.']:u==='creator'?['Priorise CPU, RAM et GPU selon les logiciels utilisés.','Vérifie les exigences de tes applications de création.']:['Privilégie un PC équilibré, fiable et évolutif.','16 Go de RAM et un SSD sont un point de départ courant.'];
 priorities.push(`Résolution : ${r}. Objectif : ${f}. Plus la résolution et les FPS visés augmentent, plus il faut vérifier des benchmarks concrets.`);
 showResult('goalResult',`<h3>Ton profil GoalMatch</h3><p class="price">${formatDA(b)}</p><ul>${priorities.map(x=>'<li>'+x+'</li>').join('')}</ul><p class="note">C’est une liste de priorités, pas encore une sélection de composants avec prix vérifiés.</p>`);
}
