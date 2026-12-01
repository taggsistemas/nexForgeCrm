/** Live BRL mask for money inputs: thousands with dots, one comma and up to two decimals (100000000 → 100.000.000). */
export function maskMoney(value:string){
 const cleaned=value.replace(/[^\d,]/g,''),[whole='',...rest]=cleaned.split(','),decimals=rest.join('').slice(0,2);
 const digits=whole.replace(/^0+(?=\d)/,'').slice(0,10),grouped=digits.replace(/\B(?=(\d{3})+(?!\d))/g,'.');
 return cleaned.includes(',')?(grouped||'0')+','+decimals:grouped;
}
/** On blur: completes the cents (1.000 → 1.000,00; 1.000,5 → 1.000,50). Empty stays empty. */
export function finishMoney(value:string){const masked=maskMoney(value);if(!masked)return masked;const [whole,decimals='']=masked.split(',');return whole+','+decimals.padEnd(2,'0');}
