const steeringLabels = { fr: ['Pilotage', 'Recommandation'], en: ['Steering', 'Recommendation'], es: ['Panel de control', 'Recomendación'] };
const mobilePlacementLabels = {
  fr: ['Au-dessus du suivi budget', 'pour'],
  en: ['Above budget tracking', 'for'],
  es: ['Sobre el seguimiento del presupuesto', 'para'],
};
const translations = {
  fr: ['Personnaliser', 'Personnaliser les KPI', 'Décochez pour masquer. Déplacez avec les flèches ou la poignée (sur ordinateur).', 'Vue d’ensemble', 'Rétablir', 'Terminer', 'Monter', 'Descendre', 'Affichage rétabli', 'Position', 'Suivi du budget', 'Disponible', 'Budget', 'Dépenses imputées', 'Détail des dépenses', 'Aucun budget sur ces dates.', 'Taux de change indisponible', 'Aucune dépense imputée.', 'Cash'],
  en: ['Customize', 'Customize KPIs', 'Uncheck to hide. Move with the arrows or the drag handle (desktop).', 'Overview', 'Reset', 'Done', 'Move up', 'Move down', 'Layout reset', 'Position', 'Budget tracking', 'Available', 'Budget', 'Budgeted spending', 'Spending details', 'No budget for these dates.', 'Exchange rate unavailable', 'No spending allocated.', 'Cash'],
  es: ['Personalizar', 'Personalizar indicadores', 'Desmarca para ocultar. Mueve con las flechas o el control (ordenador).', 'Vista general', 'Restablecer', 'Listo', 'Subir', 'Bajar', 'Diseño restablecido', 'Posición', 'Seguimiento del presupuesto', 'Disponible', 'Presupuesto', 'Gastos imputados', 'Detalle de gastos', 'No hay presupuesto para estas fechas.', 'Tipo de cambio no disponible', 'No hay gastos imputados.', 'Efectivo'],
};

export function kpiLayoutLabels(language) {
  const [open, title, hint, overview, restore, done, up, down, reset, position, budgetTitle, available, budget, spending, details, empty, fx, noSpending, cash] = translations[language] || translations.fr;
  const [aboveBudget, placementFor] = mobilePlacementLabels[language] || mobilePlacementLabels.fr;
  const [steering, recommendation] = steeringLabels[language] || steeringLabels.fr;
  return { aboveBudget, aboveBudgetFor: `${aboveBudget} ${placementFor}`, open, title, hint, overview, periods: budgetTitle, steering, recommendation, restore, done, up, down, reset, position, budgetTitle, available, budget, spending, details, empty, fx, noSpending, cash };
}
