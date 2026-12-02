/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, PrimaryColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';

@Entity('private_persona')
export class MiPrivatePersona {
	@PrimaryColumn(id())
	public id: string;

	@Column({
		...id(),
		comment: 'The ID of owner.',
	})
	public userId: MiUser['id'];

	@ManyToOne(() => MiUser, {
		createForeignKeyConstraints: false,
	})
	@JoinColumn()
	public user: MiUser | null;

	@Column('varchar', {
		length: 64,
	})
	public name: string;

	@Column('varchar', {
		length: 512,
		nullable: true,
	})
	public avatarUrl: string | null;

	@Column('varchar', {
		length: 2048,
		nullable: true,
	})
	public description: string | null;
}
