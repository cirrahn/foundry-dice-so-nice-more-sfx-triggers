class Consts {
	static MODULE_ID = "dice-so-nice-more-sfx-triggers";
}

class Idents {
	static ALL_IDENTS = new Set();

	static _addIdent (ident) {
		this.ALL_IDENTS.add(ident);
		return ident;
	}

	static getSkillIdent (skl) { return this._addIdent(`dnd5e-skill-${skl}`); }
	static getSaveIdent (skl) { return this._addIdent(`dnd5e-save-${skl}`); }
	static getAbilityTestIdent (skl) { return this._addIdent(`dnd5e-ability-test-${skl}`); }
}

class Patches {
	static _wrapperIds = {};

	static _patch__game_dice3d_box_constructor_prototype_startUnifiedBatch (fn, ...args) {
		if (!args[0]?.length) return fn(...args);

		args[0].forEach(({dice}) => dice.forEach(die => {
			if (!die.specialEffects?.some(sfx => Idents.ALL_IDENTS.has(sfx.diceType))) return;
			die.specialEffects = die.specialEffects.filter(sfx => Idents.ALL_IDENTS.has(sfx.diceType));
		}));

		return fn(...args);
	}

	static onConfigChange_isSquashNonSpecificSfx () {
		const fnPath = "game.dice3d.box.constructor.prototype.startUnifiedBatch";

		if (!game.settings.get(Consts.MODULE_ID, "isSquashNonSpecificSfx")) {
			if (this._wrapperIds[fnPath] == null) return;

			libWrapper.unregister(Consts.MODULE_ID, this._wrapperIds[fnPath]);
			delete this._wrapperIds[fnPath];
			return;
		}

		if (this._wrapperIds[fnPath] != null) return;
		this._wrapperIds[fnPath] = libWrapper.register(
			Consts.MODULE_ID,
			fnPath,
			this._patch__game_dice3d_box_constructor_prototype_startUnifiedBatch,
			"WRAPPER",
		);
	}

	/* -------------------------------------------- */

	static setRollSfx (roll, ident) {
		const die = roll.dice.find(it => it.faces === 20);
		if (die?.total == null) return;
		die.options.sfx = {id: ident, result: die.total};
	}
}

class MessageUtils {
	static getSfxIdent (message) {
		if (!message) return null;
		const {skill, ability, tool} = message.system;
		switch (message.type) {
			case "check": {
				if (skill) return Idents.getSkillIdent(skill);
				if (ability && !tool) return Idents.getAbilityTestIdent(ability);
				return null;
			}
			case "save": return ability ? Idents.getSaveIdent(ability) : null;
			default: return null;
		}
	}
}

Hooks.on("init", () => {
	game.settings.register(
		Consts.MODULE_ID,
		"isSquashNonSpecificSfx",
		{
			name: "DSNMSFXT.Squash Clashing SFX",
			hint: "DSNMSFXT.When dnd5e-specific SFX is triggered for a roll (i.e., when rolling a skill), and non-dnd5e-specific SFX is triggered (i.e., when rolling a d20 value), squash the latter SFX if both would trigger for the same roll.",
			default: false,
			type: Boolean,
			scope: "world",
			config: true,
			restricted: true,
			onChange: () => Patches.onConfigChange_isSquashNonSpecificSfx(),
		},
	);
});

Hooks.once("diceSoNiceReady", (dice3d) => {
	Patches.onConfigChange_isSquashNonSpecificSfx();

	const d20Results = [...new Array(20)].map((_, i) => `${i + 1}`);

	Object.entries(CONFIG.DND5E.skills)
		.forEach(([skl, info]) => {
			dice3d.addSFXTrigger(Idents.getSkillIdent(skl), `Skill: ${game.i18n.localize(info.label)}`, foundry.utils.deepClone(d20Results));
		});

	Object.entries(CONFIG.DND5E.abilities)
		.forEach(([abil, info]) => dice3d.addSFXTrigger(Idents.getSaveIdent(abil), `Save: ${game.i18n.localize(info.label)}`, foundry.utils.deepClone(d20Results)));

	Object.entries(CONFIG.DND5E.abilities)
		.forEach(([abil, info]) => dice3d.addSFXTrigger(Idents.getAbilityTestIdent(abil), `Ability Test: ${game.i18n.localize(info.label)}`, foundry.utils.deepClone(d20Results)));
});

Hooks.on("dnd5e.rollSkill", (rolls, {skill}) => {
	rolls.forEach(roll => Patches.setRollSfx(roll, Idents.getSkillIdent(skill)));
});

Hooks.on("dnd5e.rollSavingThrow", (rolls, {ability}) => {
	rolls.forEach(roll => Patches.setRollSfx(roll, Idents.getSaveIdent(ability)));
});

Hooks.on("dnd5e.rollAbilityCheck", (rolls, {ability}) => {
	rolls.forEach(roll => Patches.setRollSfx(roll, Idents.getAbilityTestIdent(ability)));
});

Hooks.on("diceSoNiceRollStart", (messageId, context) => {
	const ident = MessageUtils.getSfxIdent(game.messages.get(messageId));
	if (!ident) return;
	Patches.setRollSfx(context.dsnRoll || context.roll, ident);
});
