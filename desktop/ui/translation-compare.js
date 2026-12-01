'use strict';
// A compact, optional view of the exact input and the editable current result.
function updateTranslationComparison(){
 const panel=$('#translationCompare'),status=$('#translationCompareStatus'),grid=$('#translationCompareGrid');
 if(!panel||!status||!grid)return;
 const valid=!!aiResultOwner&&aiResultOwner===selected&&!!aiResultSource&&!!$('#aiResult').value.trim();
 grid.hidden=!valid;
 if(!valid){status.textContent='生成翻译或解读后，可在这里对照。';$('#translationCompareSource').value='';$('#translationCompareResult').value='';return}
 status.textContent=(aiResultPage?'第 '+aiResultPage+' 页 · ':'')+'原文为本次发送的内容；译文或解读请对照论文核查。';
 $('#translationCompareSource').value=aiResultSource;
 if(document.activeElement!==$('#translationCompareResult'))$('#translationCompareResult').value=$('#aiResult').value;
}
$('#translationCompare').addEventListener('toggle',updateTranslationComparison);
$('#aiResult').addEventListener('input',updateTranslationComparison);
$('#translationCompareResult').addEventListener('input',()=>{
 if(!aiResultOwner||aiResultOwner!==selected){updateTranslationComparison();return}
 $('#aiResult').value=$('#translationCompareResult').value;
});
updateTranslationComparison();
