/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class AddPrivatePersona1796198794964 {
	name = 'AddPrivatePersona1796198794964';

	/**
	 * @param {QueryRunner} queryRunner
	 */
	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "private_persona" ("id" character varying(32) NOT NULL, "userId" character varying(32) NOT NULL, "name" character varying(64) NOT NULL, "avatarUrl" character varying(512), "description" character varying(2048), CONSTRAINT "PK_private_persona_id" PRIMARY KEY ("id"))`);
		await queryRunner.query(`COMMENT ON COLUMN "private_persona"."userId" IS 'The ID of owner.'`);
		await queryRunner.query(`ALTER TABLE "note" ADD "personaId" character varying(32)`);
		await queryRunner.query(`COMMENT ON COLUMN "note"."personaId" IS 'The ID of private persona.'`);
	}

	/**
	 * @param {QueryRunner} queryRunner
	 */
	async down(queryRunner) {
		await queryRunner.query(`COMMENT ON COLUMN "note"."personaId" IS NULL`);
		await queryRunner.query(`ALTER TABLE "note" DROP COLUMN "personaId"`);
		await queryRunner.query(`COMMENT ON COLUMN "private_persona"."userId" IS NULL`);
		await queryRunner.query(`DROP TABLE "private_persona"`);
	}
};
