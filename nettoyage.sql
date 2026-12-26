DELETE FROM offre_element;
DELETE FROM photo;
DELETE FROM offre;
DELETE FROM restaurant;
DELETE FROM utilisateur;
DELETE FROM tentative;
DELETE FROM element WHERE statut != 'valide';
DELETE FROM signalement;
DELETE FROM stat;
