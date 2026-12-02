/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class AddPrivateFileFlag1796206516514 {
	name = 'AddPrivateFileFlag1796206516514';

	/**
	 * @param {QueryRunner} queryRunner
	 */
	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "drive_file" ADD "isPrivate" boolean NOT NULL DEFAULT false');
		await queryRunner.query('COMMENT ON COLUMN "drive_file"."isPrivate" IS \'Whether the DriveFile is only accessible by its owner.\'');
	}

	/**
	 * @param {QueryRunner} queryRunner
	 */
	async down(queryRunner) {
		await queryRunner.query('COMMENT ON COLUMN "drive_file"."isPrivate" IS NULL');
		await queryRunner.query('ALTER TABLE "drive_file" DROP COLUMN "isPrivate"');
	}
};
