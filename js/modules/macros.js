/**
 * Motor de Cálculo Energético e Macronutrientes
 */

// Equação Mifflin-St Jeor (TMB)
export function calcularTMB(sexo, peso, altura, idade) {
  if (sexo === 'm') {
    return (10 * peso) + (6.25 * altura) - (5 * idade) + 5;
  }
  return (10 * peso) + (6.25 * altura) - (5 * idade) - 161;
}

// Gasto Energético Total (GET / TDEE)
export function calcularGET(tmb, fatorAtividade) {
  return tmb * fatorAtividade;
}

// Divisão de Macronutrientes com ajuste dinâmico de Proteína e Gordura
export function calcularMacros(peso, caloriasMeta, gKgProteina = 2.0, gKgGordura = 1.0) {
  // 1. Proteínas: 4 kcal por grama
  const proteinaG = Math.round(peso * gKgProteina);
  const proteinaKcal = proteinaG * 4;

  // 2. Gorduras: 9 kcal por grama
  const gorduraG = Math.round(peso * gKgGordura);
  const gorduraKcal = gorduraG * 9;

  // 3. Carboidratos: compensam o saldo calórico restante (4 kcal por grama)
  const caloriasRestantes = caloriasMeta - (proteinaKcal + gorduraKcal);
  const carboG = Math.max(0, Math.round(caloriasRestantes / 4));
  const carboKcal = carboG * 4;
  const gKgCarbo = (carboG / peso).toFixed(1);

  // Percentuais de cada macronutriente face ao VET/caloriasMeta
  const pctProteina = Math.round((proteinaKcal / caloriasMeta) * 100);
  const pctGordura = Math.round((gorduraKcal / caloriasMeta) * 100);
  const pctCarbo = Math.round((carboKcal / caloriasMeta) * 100);

  return {
    proteina: { g: proteinaG, kcal: proteinaKcal, gKg: gKgProteina, pct: pctProteina },
    gordura: { g: gorduraG, kcal: gorduraKcal, gKg: gKgGordura, pct: pctGordura },
    carboidrato: { g: carboG, kcal: carboKcal, gKg: gKgCarbo, pct: pctCarbo },
    saldoNegativo: caloriasRestantes < 0
  };
}